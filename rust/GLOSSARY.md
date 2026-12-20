# Glossary

Current's terms, what they mean, and their names in Rust. Add a row whenever a unit brings a new
term, so every unit names the same thing the same way.

| Term | Meaning | Rust |
|---|---|---|
| project | A `.splice` file: tracks, clips, media list, settings (JSON) | `project::Project` |
| clip | One item on a track: video, image, title, element, background, audio, adjust | `project::Clip` |
| media | An imported file in Project Media | `project::Media` |
| proxy | An H.264/AAC MP4 made from a file the engine cannot play, in the cache | `encoder::proxy_args` |
| export | Rendering the timeline to MP4, MOV, WebM or MP3 | `encoder::export_args` |
| recording clean-up | Rewrapping a recorder's WebM/MP4 so it has a duration and seek index | `encoder::remux_args` |
| captions | Word-timed text from whisper-cli | `captions::parse_whisper` |
| Assistant | Claude editing the open project (panel with an API key, or the connector) | `assistant` |
| connector | The socket Claude's apps reach Current through, via mcp/bridge.js | `connector` |
| library item | Built-in title, sticker, background, music, sound effect, sequence | `library::Item` |
| theme | The editor's color theme (Pine default) | `themes::Theme` |
| user data folder | Settings, cache, models, recent projects | `paths::user_dir` |
