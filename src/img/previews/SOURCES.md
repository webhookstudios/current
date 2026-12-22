# Preview footage

Each uploader identifies the recording as their own work and dedicates it under
[CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). No credit required.
These links document provenance for maintainers. No audio or external requests
are used at runtime. Checked 2026-12-15.

- [cascade](https://commons.wikimedia.org/wiki/File:Bigora_waterfall.webm) cropped to 1280×720 at (100,350)
- [falls](https://commons.wikimedia.org/wiki/File:Athirapally_falls.webm)
- [lake](https://commons.wikimedia.org/wiki/File:Pangong_Tso_Waves.webm) cropped and slowed for the five-second loop. Use no input seek and prepend `crop=1344:756:450:150,setpts=1.4*PTS,` before fps.

The waterfall sheets contain seconds 1–6 at 20 fps in row-major order.
All three sheets use the same layout and frame rate. The still is frame zero. To regenerate with FFmpeg, insert the crop before
fps for cascade.

    ffmpeg -ss 1 -i INPUT.webm -an -vf 'fps=20,scale=320:180:flags=lanczos,tile=10x10' -frames:v 1 -q:v 4 NAME-motion.jpg
    ffmpeg -i NAME-motion.jpg -vf 'crop=320:180:0:0' -frames:v 1 -q:v 2 NAME.jpg

## Still photographs

The linked file pages specify CC0 1.0. Center cropped to 320 × 180 for offline preview use only.

- [architecture](https://commons.wikimedia.org/wiki/File:Glass_office_tower_in_Pinheiros%2C_S%C3%A3o_Paulo.jpg)
- [skyline](https://commons.wikimedia.org/wiki/File:San_Francisco_city_skyline.jpg)
- [lecture](https://commons.wikimedia.org/wiki/File:Ohio_University_Lecture_Hall.jpg)
- [classroom](https://commons.wikimedia.org/wiki/File:Empty_Lecture_Room_Interior.jpg)
- [studio](https://commons.wikimedia.org/wiki/File:Radio_FM_Recording_Studio_2026.jpg)
- [keys](https://commons.wikimedia.org/wiki/File:Computer_keyboard_rainbow.jpg)
- [keyboard](https://commons.wikimedia.org/wiki/File:GamingKeyboard.jpg)
- [headset](https://commons.wikimedia.org/wiki/File:Stereo_headset.jpg)
- [roses](https://commons.wikimedia.org/wiki/File:Red_roses_%28Rosa%29_bouquet_with_water_droplets_01.jpg)
- [night](https://commons.wikimedia.org/wiki/File:Iconic_Skyline_of_New_York_City.jpg)
- [running](https://pxhere.com/en/photo/1536957)
- [lane](https://pxhere.com/en/photo/621906)
- [hoop](https://pxhere.com/en/photo/1560701)
- [berry](https://pxhere.com/en/photo/1561671)
- [fruit](https://pxhere.com/en/photo/1596596)
- [coast](https://pxhere.com/en/photo/984687)
- [sand](https://pxhere.com/en/photo/662156)
- [puppy](https://pxhere.com/en/photo/906730)
- [guitar](https://pxhere.com/en/photo/984398)
- [canal](https://pxhere.com/en/photo/1190458)
- [circuit](https://pxhere.com/en/photo/1087999)
- [brushes](https://pxhere.com/en/photo/962446)
- [paint](https://pxhere.com/en/photo/1560145)
- [reception](https://pxhere.com/en/photo/482827)
- [mic](https://pxhere.com/en/photo/591613)
- [balloons](https://pxhere.com/en/photo/1627989)

## Additional CC0 motion previews

The creators marked these as their own work under CC0 1.0. Each silent sheet
uses the same format as above, with a center crop to 16:9 before tiling.

- [downtown](https://commons.wikimedia.org/wiki/File:DTLA_by_night,_Los_Angeles_July_2022.webm) 1–6 seconds
- [flight](https://commons.wikimedia.org/wiki/File:Flight_over_clouds.webm) 2–7 seconds
- [waves](https://commons.wikimedia.org/wiki/File:Vagues_%C3%A0_la_plage_de_Flic-en-Flac.webm) 4–9 seconds
- [typing](https://commons.wikimedia.org/wiki/File:Speed_typing_with_dvorak.webm) 5–10 seconds, hands and keyboard only
- [flowers](https://commons.wikimedia.org/wiki/File:Bees_on_flowers.webm) 2–7 seconds

## Fieldwork previews

Four silent five-second extracts, each from an own-work upload marked CC0 1.0.
The clip names are also used for the 20 fps preview sheets. Crop dimensions and
origins are in source pixels. The interview illustrates an editorial setting.

- [lanes](https://commons.wikimedia.org/wiki/File:Swimming_tournament.webm) from 1 s, crop 320×180 at (0,30)
- [interview](https://commons.wikimedia.org/wiki/File:Teadlane_miiniv%C3%A4ljal,_Mari_Moora.webm) from 13 s, crop 1600×900 at (224,168)
- [workshop](https://commons.wikimedia.org/wiki/File:Video_laboratorio.webm) from 1 s, crop 1152×648 at (328,432)
- [pour](https://commons.wikimedia.org/wiki/File:Machine_%C3%A0_caf%C3%A9_%C3%A0_l%27h%C3%B4tel_de_la_Cloche_%28Dole,_Jura,_France%29.webm) from 22.6 s, crop 640×360 at (580,176)
