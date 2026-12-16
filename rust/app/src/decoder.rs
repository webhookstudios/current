//! Sequential export decoding. One bounded pipe per visible video, including both
//! sides of a transition. The compositor still handles transforms and effects.
use std::{
    collections::HashMap,
    io::Read,
    path::PathBuf,
    process::{Child, Stdio},
    sync::{LazyLock, Mutex, mpsc},
    time::Duration,
};

#[derive(serde::Deserialize)]
struct Request {
    id: String,
    path: PathBuf,
    width: u32,
    height: u32,
    time: f64,
    rate: f64,
    index: u64,
}

struct Stream {
    child: Child,
    frames: mpsc::Receiver<Vec<u8>>,
    next: u64,
    start: f64,
    rate: f64,
    size: (u32, u32),
    path: PathBuf,
}

impl Drop for Stream {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

impl Stream {
    fn open(r: &Request) -> Result<Self, String> {
        let pixels = u64::from(r.width) * u64::from(r.height);
        if !(1..=4096 * 2160 * 4).contains(&pixels)
            || !r.path.is_file()
            || !(0.1..=1000.).contains(&r.rate)
            || !(0.0..=1e8).contains(&r.time)
        {
            return Err("Invalid export video source or dimensions".into());
        }
        // Seek slightly early so a cut between frames still has the preceding
        // picture. Round timestamps up to the first tick on which they are due.
        // Include a two-microsecond tolerance for AVTB conversion. Without
        // it 30 -> 60 fps can alternate three copies and one copy of a frame.
        // Pad the last picture when the audio track outlasts the video.
        let seek = (r.time - 1.).max(0.);
        let filter = format!(
            "tpad=stop_mode=clone:stop=-1,settb=AVTB,setpts=PTS-{:.6}/TB,fps={:.9}:start_time=0:round=up,scale={}:{}",
            r.time - seek + 0.000002,
            r.rate,
            r.width,
            r.height
        );
        let mut child = crate::encoder::ffmpeg()
            .args([
                "-nostdin",
                "-loglevel",
                "error",
                "-protocol_whitelist",
                "file,pipe",
                "-ss",
                &seek.to_string(),
                "-threads",
                "2",
                "-i",
            ])
            .arg(&r.path)
            .args([
                "-map",
                "0:v:0",
                "-filter_threads",
                "1",
                "-vf",
                &filter,
                "-threads",
                "1",
                "-pix_fmt",
                "rgba",
                "-f",
                "rawvideo",
                "pipe:1",
            ])
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .spawn()
            .map_err(|e| e.to_string())?;
        let mut out = child.stdout.take().unwrap();
        let (tx, frames) = mpsc::sync_channel(0);
        std::thread::spawn(move || {
            loop {
                let mut bytes = vec![0; pixels as usize * 4];
                if out.read_exact(&mut bytes).is_err() || tx.send(bytes).is_err() {
                    break;
                }
            }
        });
        Ok(Self {
            child,
            frames,
            next: r.index,
            start: r.time - r.index as f64 / r.rate,
            rate: r.rate,
            size: (r.width, r.height),
            path: r.path.clone(),
        })
    }

    fn matches(&self, r: &Request) -> bool {
        r.index >= self.next
            && r.index - self.next <= 8
            && self.rate == r.rate
            && self.size == (r.width, r.height)
            && self.path == r.path
            && (self.start + r.index as f64 / r.rate - r.time).abs() < 0.00001
    }
}

static STREAMS: LazyLock<Mutex<HashMap<String, Stream>>> = LazyLock::new(Default::default);

pub fn clear() {
    STREAMS.lock().unwrap().clear();
}

pub fn frame(body: &[u8]) -> Result<Vec<u8>, String> {
    let r: Request = serde_json::from_slice(body).map_err(|e| e.to_string())?;
    let mut streams = STREAMS.lock().unwrap();
    if !streams.get(&r.id).is_some_and(|s| s.matches(&r)) {
        streams.remove(&r.id);
        if streams.len() >= 16 {
            return Err("Too many simultaneous video streams".into());
        }
        streams.insert(r.id.clone(), Stream::open(&r)?);
    }
    let stream = streams.get_mut(&r.id).unwrap();
    // A busy preview can skip a few output ticks. Drain those pictures rather
    // than restarting FFmpeg at every dropped tick. Export is always sequential.
    let frames = r.index - stream.next + 1;
    let deadline = std::time::Instant::now() + Duration::from_secs(15);
    let result = (0..frames).try_fold(Vec::new(), |_, _| {
        stream
            .frames
            .recv_timeout(deadline.saturating_duration_since(std::time::Instant::now()))
    });
    match result {
        Ok(bytes) => {
            stream.next = r.index.saturating_add(1);
            Ok(bytes)
        }
        Err(e) => {
            streams.remove(&r.id);
            Err(format!("Video decode at {:.3}s: {e}", r.time))
        }
    }
}

pub fn close(id: String) -> Result<String, String> {
    STREAMS.lock().unwrap().remove(&id);
    Ok(String::new())
}
