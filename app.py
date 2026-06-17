import time
import requests
import xml.etree.ElementTree as ET
from flask import Flask, render_template, jsonify, request
from bs4 import BeautifulSoup

app = Flask(__name__)

# Constants
FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"
CACHE_EXPIRY_SECONDS = 300  # Cache feed for 5 minutes by default

# Simple In-Memory Cache
_cache = {
    "data": None,
    "last_fetched": 0
}

def fetch_and_parse_feed(force_refresh=False):
    now = time.time()
    if not force_refresh and _cache["data"] and (now - _cache["last_fetched"] < CACHE_EXPIRY_SECONDS):
        return _cache["data"], False  # Return cached data, not fresh fetched

    try:
        response = requests.get(FEED_URL, timeout=10)
        response.raise_for_status()
    except Exception as e:
        # If fetch fails but we have cached data, fallback to cache
        if _cache["data"]:
            return _cache["data"], True
        raise e

    root = ET.fromstring(response.content)
    ns = {'atom': 'http://www.w3.org/2005/Atom'}
    
    entries = []
    
    for entry_idx, entry_el in enumerate(root.findall('atom:entry', ns)):
        title = entry_el.find('atom:title', ns).text
        updated = entry_el.find('atom:updated', ns).text
        link_el = entry_el.find('atom:link[@rel="alternate"]', ns)
        link = link_el.attrib.get('href') if link_el is not None else ""
        content_el = entry_el.find('atom:content', ns)
        content_html = content_el.text if content_el is not None else ""
        
        # Parse individual updates from the CDATA HTML content
        soup = BeautifulSoup(content_html, 'html.parser')
        updates = []
        
        current_type = "Update"
        current_chunks = []
        update_counter = 0
        
        for child in soup.children:
            if child.name == 'h3':
                if current_chunks:
                    update_text = ''.join(c.get_text() if hasattr(c, 'get_text') else str(c) for c in current_chunks).strip()
                    update_html = ''.join(str(c) for c in current_chunks).strip()
                    updates.append({
                        "id": f"up_{entry_idx}_{update_counter}",
                        "type": current_type,
                        "html": update_html,
                        "text": update_text
                    })
                    update_counter += 1
                    current_chunks = []
                current_type = child.get_text().strip()
            else:
                current_chunks.append(child)
                
        # Append the final chunk
        if current_chunks:
            update_text = ''.join(c.get_text() if hasattr(c, 'get_text') else str(c) for c in current_chunks).strip()
            update_html = ''.join(str(c) for c in current_chunks).strip()
            updates.append({
                "id": f"up_{entry_idx}_{update_counter}",
                "type": current_type,
                "html": update_html,
                "text": update_text
            })
            
        entries.append({
            "id": f"entry_{entry_idx}",
            "date": title,
            "updated": updated,
            "link": link,
            "updates": updates
        })
        
    _cache["data"] = entries
    _cache["last_fetched"] = now
    return entries, True

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/releases')
def get_releases():
    force_refresh = request.args.get('refresh', 'false').lower() == 'true'
    try:
        data, is_fresh = fetch_and_parse_feed(force_refresh=force_refresh)
        return jsonify({
            "success": True,
            "fresh": is_fresh,
            "last_fetched": time.strftime('%Y-%m-%d %H:%M:%S', time.localtime(_cache["last_fetched"])),
            "data": data
        })
    except Exception as e:
        return jsonify({
            "success": False,
            "error": str(e)
        }), 500

if __name__ == '__main__':
    app.run(debug=True, port=5001)
