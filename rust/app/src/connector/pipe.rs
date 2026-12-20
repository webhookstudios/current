//! Local byte-mode named pipes. Node's net.createConnection speaks this protocol too.
use std::{
    fs::{File, OpenOptions},
    io,
    os::windows::{
        fs::OpenOptionsExt,
        io::{AsRawHandle, FromRawHandle},
    },
    ptr::{null, null_mut},
    time::Duration,
};
use windows_sys::Win32::{
    Foundation::{ERROR_PIPE_CONNECTED, ERROR_PIPE_LISTENING, INVALID_HANDLE_VALUE, LocalFree},
    Security::{
        Authorization::ConvertStringSecurityDescriptorToSecurityDescriptorW, SECURITY_ATTRIBUTES,
    },
    Storage::FileSystem::{
        FILE_FLAG_FIRST_PIPE_INSTANCE, PIPE_ACCESS_DUPLEX, SECURITY_IDENTIFICATION,
        SECURITY_SQOS_PRESENT,
    },
    System::Pipes::*,
};

fn name() -> String {
    use sha2::{Digest, Sha256};
    let path = super::socket_path().to_string_lossy().to_lowercase();
    format!(r"\\.\pipe\Current-{:x}", Sha256::digest(path.as_bytes()))
}

pub fn client() -> io::Result<File> {
    let path = name();
    // Only wait if a server exists but all its instances are busy.
    for _ in 0..20 {
        match OpenOptions::new()
            .read(true)
            .write(true)
            .custom_flags(SECURITY_SQOS_PRESENT | SECURITY_IDENTIFICATION)
            .open(&path)
        {
            Err(e) if e.raw_os_error() == Some(231) => {
                std::thread::sleep(Duration::from_millis(20))
            }
            result => return result,
        }
    }
    Err(io::ErrorKind::TimedOut.into())
}

pub fn ready(file: &File, tick: Duration) -> io::Result<bool> {
    let mut bytes = 0;
    // SAFETY: the borrowed handle lives through the query; only the byte count is requested.
    if unsafe {
        PeekNamedPipe(
            file.as_raw_handle(),
            null_mut(),
            0,
            null_mut(),
            &mut bytes,
            null_mut(),
        )
    } == 0
    {
        return Err(io::Error::last_os_error());
    }
    if bytes == 0 {
        std::thread::sleep(tick.min(Duration::from_millis(20)));
    }
    Ok(bytes != 0)
}

pub fn listen(first: bool) -> io::Result<File> {
    let path: Vec<_> = name().encode_utf16().chain([0]).collect();
    // Protected DACL granting access only to the owner. Never accept remote clients.
    let acl: Vec<_> = "D:P(A;;GA;;;OW)".encode_utf16().chain([0]).collect();
    let mut descriptor = null_mut();
    // SAFETY: both strings are terminated and the descriptor stays live through CreateNamedPipeW.
    unsafe {
        if ConvertStringSecurityDescriptorToSecurityDescriptorW(
            acl.as_ptr(),
            1,
            &mut descriptor,
            null_mut(),
        ) == 0
        {
            return Err(io::Error::last_os_error());
        }
        let attrs = SECURITY_ATTRIBUTES {
            nLength: std::mem::size_of::<SECURITY_ATTRIBUTES>() as u32,
            lpSecurityDescriptor: descriptor,
            bInheritHandle: 0,
        };
        let flags = PIPE_ACCESS_DUPLEX
            | if first {
                FILE_FLAG_FIRST_PIPE_INSTANCE
            } else {
                0
            };
        let handle = CreateNamedPipeW(
            path.as_ptr(),
            flags,
            PIPE_NOWAIT | PIPE_REJECT_REMOTE_CLIENTS,
            PIPE_UNLIMITED_INSTANCES,
            65536,
            65536,
            0,
            &attrs,
        );
        let result = if handle == INVALID_HANDLE_VALUE {
            Err(io::Error::last_os_error())
        } else {
            Ok(File::from_raw_handle(handle))
        };
        LocalFree(descriptor);
        result
    }
}

pub fn accept(pipe: &File) -> io::Result<bool> {
    let handle = pipe.as_raw_handle();
    // SAFETY: synchronous handle with a live File owner. Restore blocking I/O for the worker.
    unsafe {
        if ConnectNamedPipe(handle, null_mut()) == 0 {
            let e = io::Error::last_os_error();
            match e.raw_os_error().map(|n| n as u32) {
                Some(ERROR_PIPE_LISTENING) => return Ok(false),
                Some(ERROR_PIPE_CONNECTED) => {}
                _ => return Err(e),
            }
        }
        if SetNamedPipeHandleState(handle, &PIPE_WAIT, null(), null()) == 0 {
            return Err(io::Error::last_os_error());
        }
    }
    Ok(true)
}

#[test]
fn node_compatible_byte_stream() {
    use std::io::{Read, Write};
    let mut server = listen(true).unwrap();
    let mut peer = client().unwrap();
    assert!(accept(&server).unwrap());
    peer.write_all(b"hi").unwrap();
    let mut buf = [0; 2];
    server.read_exact(&mut buf).unwrap();
    assert_eq!(&buf, b"hi");
    server.write_all(b"ok").unwrap();
    assert!(ready(&peer, Duration::ZERO).unwrap());
    peer.read_exact(&mut buf).unwrap();
    assert_eq!(&buf, b"ok");
}
