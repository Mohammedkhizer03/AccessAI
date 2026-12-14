# AccessAI
pip install -r requirements.txt && playwright install chromium
curl -L -o static/vendor/axe.min.js https://cdnjs.cloudflare.com/ajax/libs/axe-core/4.10.2/axe.min.js   # optional; falls back to CDN
python app.py   # http://localhost:5000   (set ALLOW_LOCAL=1 to scan localhost sites)
