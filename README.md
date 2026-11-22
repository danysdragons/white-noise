# White Noise Mixer

A static Web Audio app for mixing multiple colors of noise and randomizing the mix manually, on a fixed interval, or on variable intervals.

## GitHub Pages

The app deploys from `main` with GitHub Actions. Every push to `main` uploads the static files in this repository and republishes GitHub Pages.

## Run

Serve the folder locally:

```sh
python3 -m http.server 8000
```

Then open `http://localhost:8000`.

Audio starts only after pressing `Start Audio`, which is required by browser autoplay rules.
