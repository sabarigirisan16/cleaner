import os
import io
import time
import uuid
from flask import Flask, request, jsonify, render_template, send_from_directory
import fitz
import easyocr
import numpy as np
from PIL import Image, ImageDraw

app = Flask(__name__)

# Configuration
UPLOAD_FOLDER = os.path.join(app.root_path, 'static', 'uploads')
OUTPUT_FOLDER = os.path.join(app.root_path, 'static', 'output')
app.config['MAX_CONTENT_LENGTH'] = 32 * 1024 * 1024  # 32MB Max file size

# Ensure directories exist
os.makedirs(UPLOAD_FOLDER, exist_ok=True)
os.makedirs(OUTPUT_FOLDER, exist_ok=True)

# Initialize EasyOCR Reader globally to save time on requests
# We initialize English reader.
print("Initializing EasyOCR reader...")
reader = easyocr.Reader(['en'], gpu=False)
print("EasyOCR reader initialized.")

# Helper to convert hex color to RGB tuple for Pillow and PyMuPDF
def hex_to_rgb(hex_str):
    hex_str = hex_str.lstrip('#')
    if len(hex_str) == 3:
        hex_str = ''.join(c*2 for c in hex_str)
    r = int(hex_str[0:2], 16)
    g = int(hex_str[2:4], 16)
    b = int(hex_str[4:6], 16)
    return r, g, b

def clean_old_files():
    """Delete files older than 1 hour in uploads and output folders."""
    now = time.time()
    for folder in [UPLOAD_FOLDER, OUTPUT_FOLDER]:
        for filename in os.listdir(folder):
            filepath = os.path.join(folder, filename)
            try:
                # If file is older than 3600 seconds
                if os.path.getmtime(filepath) < now - 3600:
                    if os.path.isfile(filepath):
                        os.remove(filepath)
            except Exception as e:
                print(f"Error cleaning file {filepath}: {e}")

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/redact', methods=['POST'])
def redact():
    clean_old_files()  # Run cleanup periodically on request
    
    if 'file' not in request.files:
        return jsonify({'success': False, 'error': 'No file uploaded'}), 400
        
    file = request.files['file']
    keyword = request.form.get('keyword', '').strip()
    case_sensitive = request.form.get('case_sensitive', 'false').lower() == 'true'
    ocr_images = request.form.get('ocr_images', 'true').lower() == 'true'
    color_hex = request.form.get('color', '#ffffff').strip()
    
    if not file or file.filename == '':
        return jsonify({'success': False, 'error': 'No selected file'}), 400
        
    if not file.filename.lower().endswith('.pdf'):
        return jsonify({'success': False, 'error': 'Only PDF files are supported'}), 400
        
    if not keyword:
        return jsonify({'success': False, 'error': 'Keyword cannot be empty'}), 400
        
    # Generate unique filenames
    unique_id = uuid.uuid4().hex
    original_basename = os.path.splitext(os.path.basename(file.filename))[0]
    # Clean file name of non-alphanumeric chars
    safe_basename = "".join(c for c in original_basename if c.isalnum() or c in (' ', '_', '-')).strip()
    safe_basename = safe_basename.replace(' ', '_')
    
    input_filename = f"{safe_basename}_{unique_id}.pdf"
    output_filename = f"cleaned_{safe_basename}_{unique_id}.pdf"
    
    input_path = os.path.join(UPLOAD_FOLDER, input_filename)
    output_path = os.path.join(OUTPUT_FOLDER, output_filename)
    
    file.save(input_path)
    
    start_time = time.time()
    
    try:
        doc = fitz.open(input_path)
        
        native_count = 0
        images_processed = 0
        image_matches = 0
        
        # Determine RGB tuples
        # For PyMuPDF: float values between 0 and 1
        # For Pillow: int values between 0 and 255
        r_int, g_int, b_int = hex_to_rgb(color_hex)
        fitz_color = (r_int / 255.0, g_int / 255.0, b_int / 255.0)
        pillow_color = (r_int, g_int, b_int)
        
        keyword_lower = keyword.lower()
        
        for page_num in range(len(doc)):
            page = doc[page_num]
            
            # 1. Native text search and redact
            # flags = fitz.TEXT_DEHYPHENATE | (0 if case_sensitive else fitz.TEXT_DEHYPHENATE)
            # PyMuPDF search_for has a case_sensitive parameter
            text_instances = page.search_for(keyword)
            if case_sensitive:
                text_instances = [
                    rect for rect in text_instances
                    if keyword in page.get_text("text", clip=rect)
                ]
            if text_instances:
                for inst in text_instances:
                    page.add_redact_annot(inst, fill=fitz_color)
                    native_count += 1
            
            # 2. OCR text (full page OCR to catch text inside images, vector graphics, etc.)
            if ocr_images:
                images_processed += 1
                try:
                    # Render page at its original rotation for horizontal text OCR alignment
                    zoom = 300 / 72
                    mat = fitz.Matrix(zoom, zoom)
                    pix = page.get_pixmap(matrix=mat)
                    
                    img_bytes = pix.tobytes("png")
                    img = Image.open(io.BytesIO(img_bytes))
                    img_np = np.array(img)
                    
                    ocr_results = reader.readtext(img_np)
                    
                    for bbox, text, conf in ocr_results:
                        match = False
                        if case_sensitive:
                            if keyword in text:
                                match = True
                        else:
                            if keyword_lower in text.lower():
                                match = True
                                
                        if match:
                            xs = [pt[0] for pt in bbox]
                            xs_val = [p for p in xs]
                            ys = [pt[1] for pt in bbox]
                            ys_val = [p for p in ys]
                            x0 = min(xs_val) / zoom
                            y0 = min(ys_val) / zoom
                            x1 = max(xs_val) / zoom
                            y1 = max(ys_val) / zoom
                            
                            # Convert coordinates from rotated visual space to unrotated space
                            rect_rotated = fitz.Rect(x0, y0, x1, y1)
                            rect_unrotated = rect_rotated * page.derotation_matrix
                            
                            # Draw solid white/colored paint over the area (essential for vector graphics/drawings)
                            page.draw_rect(rect_unrotated, color=fitz_color, fill=fitz_color)
                            
                            # Add redact annotation to also purge any selectable text characters
                            page.add_redact_annot(rect_unrotated, fill=fitz_color)
                            
                            image_matches += 1
                except Exception as ocr_err:
                    print(f"Error performing OCR on page {page_num + 1}: {ocr_err}")
            
            # Apply all redactions on the page (purging text/graphics/images under redaction rectangles)
            page.apply_redactions()
                
        doc.save(output_path)
        doc.close()
        
        # Clean up original file
        if os.path.exists(input_path):
            os.remove(input_path)
            
        elapsed_time = time.time() - start_time
        
        return jsonify({
            'success': True,
            'filename': output_filename,
            'download_url': f'/static/output/{output_filename}',
            'stats': {
                'native_matches': native_count,
                'images_processed': images_processed,
                'image_matches': image_matches,
                'processing_time': round(elapsed_time, 2)
            }
        })
        
    except Exception as e:
        # Cleanup
        if os.path.exists(input_path):
            try: os.remove(input_path)
            except: pass
        if os.path.exists(output_path):
            try: os.remove(output_path)
            except: pass
            
        import traceback
        traceback.print_exc()
        return jsonify({'success': False, 'error': f'Processing error: {str(e)}'}), 500

if __name__ == '__main__':
    # Listen on port 8000
    app.run(host='0.0.0.0', port=8000, debug=True)
