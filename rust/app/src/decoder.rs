//! Sequential export decoding. One bounded pipe per visible video, including both
//! sides of a transition. The compositor still handles transforms and effects.
use std::{
    collections::HashMap,
    io::Read,
    path::PathBuf,
    process::{Child, Stdio},
    sync::{Arc, LazyLock, Mutex, mpsc},
    time::Duration,
};

#[derive(serde::Deserialize)]
pub(crate) struct Request {
    id: String,
    path: PathBuf,
    pub width: u32,
    pub height: u32,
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
    last: Option<(f64, Arc<Vec<u8>>)>,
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
        // Keep pictures between the previous keyframe and the requested time
        // for the fps filter. This avoids decoding a second of extra preroll
        // on each seek, while retaining the picture covering a cut.
        // Include a two-microsecond tolerance for AVTB conversion. Without
        // it 30 -> 60 fps can alternate three copies and one copy of a frame.
        // Pad the last picture when the audio track outlasts the video.
        let filter = format!(
            "tpad=stop_mode=clone:stop=-1,settb=AVTB,setpts=PTS-2,fps={:.9}:start_time=0:round=up,scale={}:{}",
            r.rate, r.width, r.height
        );
        let mut child = crate::encoder::ffmpeg()
            .args([
                "-nostdin",
                "-loglevel",
                "error",
                "-protocol_whitelist",
                "file,pipe",
                "-noaccurate_seek",
                "-ss",
                &r.time.to_string(),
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
            last: None,
        })
    }

    fn matches(&self, r: &Request) -> bool {
        r.index >= self.next
            && r.index - self.next <= 24
            && self.rate == r.rate
            && self.size == (r.width, r.height)
            && self.path == r.path
            && (self.start + r.index as f64 / r.rate - r.time).abs() < 0.00001
    }
}

// Keep the registry lock short. Starting or reading one decoder must not stall
// the other side of a transition while FFmpeg seeks to its first picture.
type StreamSlot = Arc<Mutex<Option<Stream>>>;
static STREAMS: LazyLock<Mutex<HashMap<String, StreamSlot>>> = LazyLock::new(Default::default);

pub fn clear() {
    let streams = std::mem::take(&mut *STREAMS.lock().unwrap());
    drop(streams);
}

pub fn frame(body: &[u8]) -> Result<Vec<u8>, String> {
    let r: Request = serde_json::from_slice(body).map_err(|e| e.to_string())?;
    decode(&r, false).map(Arc::unwrap_or_clone)
}

pub(crate) fn decode(r: &Request, retain_last: bool) -> Result<Arc<Vec<u8>>, String> {
    let slot = {
        let mut streams = STREAMS.lock().unwrap();
        if let Some(slot) = streams.get(&r.id) {
            Arc::clone(slot)
        } else {
            if streams.len() >= 16 {
                // A failed request can leave an empty slot for a retry. It
                // doesn't count as a stream once no request holds it.
                streams.retain(|_, slot| {
                    Arc::strong_count(slot) > 1 || slot.try_lock().map_or(true, |stream| stream.is_some())
                });
                if streams.len() >= 16 {
                    return Err("Too many simultaneous video streams".into());
                }
            }
            let slot = Arc::new(Mutex::new(None));
            streams.insert(r.id.clone(), Arc::clone(&slot));
            slot
        }
    };
    let mut stream = slot.lock().unwrap();
    if let Some(stream) = stream.as_ref()
        && stream.path == r.path
        && stream.size == (r.width, r.height)
        && let Some((time, bytes)) = &stream.last
        && *time == r.time
    {
        return Ok(Arc::clone(bytes));
    }
    if !stream.as_ref().is_some_and(|s| s.matches(r)) {
        *stream = None;
        *stream = Some(Stream::open(r)?);
    }
    let active = stream.as_mut().unwrap();
    // A busy preview can skip a few output ticks. Drain those pictures rather
    // than restarting FFmpeg at every dropped tick. Export is always sequential.
    active.last = None;
    let frames = r.index - active.next + 1;
    let deadline = std::time::Instant::now() + Duration::from_secs(15);
    let result = (0..frames).try_fold(Vec::new(), |_, _| {
        active
            .frames
            .recv_timeout(deadline.saturating_duration_since(std::time::Instant::now()))
    });
    match result {
        Ok(bytes) => {
            active.next = r.index.saturating_add(1);
            let bytes = Arc::new(bytes);
            if retain_last {
                active.last = Some((r.time, Arc::clone(&bytes)));
            }
            Ok(bytes)
        }
        Err(e) => {
            *stream = None;
            Err(format!("Video decode at {:.3}s: {e}", r.time))
        }
    }
}

pub fn close(id: String) -> Result<String, String> {
    let stream = STREAMS.lock().unwrap().remove(&id);
    drop(stream);
    Ok(String::new())
}
