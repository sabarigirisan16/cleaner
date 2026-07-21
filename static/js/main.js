document.addEventListener('DOMContentLoaded', () => {
    // DOM Elements
    const dropZone = document.getElementById('drop-zone');
    const fileInput = document.getElementById('file-input');
    const dropZoneContent = dropZone.querySelector('.drop-zone-content');
    const fileInfo = document.getElementById('file-info');
    const fileName = document.getElementById('file-name');
    const fileSize = document.getElementById('file-size');
    const removeFileBtn = document.getElementById('remove-file');
    
    const redactForm = document.getElementById('redact-form');
    const keywordInput = document.getElementById('keyword-input');
    const caseSensitiveInput = document.getElementById('case-sensitive-input');
    const ocrImagesInput = document.getElementById('ocr-images-input');
    const colorInput = document.getElementById('color-input');
    const colorPills = document.querySelectorAll('.color-pill');
    const submitBtn = document.getElementById('submit-btn');
    const btnText = document.getElementById('btn-text');

    const stateIdle = document.getElementById('state-idle');
    const stateRunning = document.getElementById('state-running');
    const stateSuccess = document.getElementById('state-success');
    const progressFill = document.getElementById('progress-bar-fill');
    const stepLabel = document.querySelector('.current-step-label');
    const consoleLogs = document.getElementById('console-logs');

    const statNative = document.getElementById('stat-native');
    const statImages = document.getElementById('stat-images');
    const statImageMatches = document.getElementById('stat-image-matches');
    const statTime = document.getElementById('stat-time');
    const downloadBtn = document.getElementById('download-btn');
    const resetBtn = document.getElementById('reset-btn');
    const pdfPreview = document.getElementById('pdf-preview');

    let selectedFile = null;

    // Helper to format bytes
    function formatBytes(bytes, decimals = 2) {
        if (bytes === 0) return '0 Bytes';
        const k = 1024;
        const dm = decimals < 0 ? 0 : decimals;
        const sizes = ['Bytes', 'KB', 'MB', 'GB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
    }

    // Toggle button state based on inputs
    function validateForm() {
        const keywordValid = keywordInput.value.trim().length > 0;
        const fileValid = selectedFile !== null;
        
        if (keywordValid && fileValid) {
            submitBtn.classList.remove('disabled');
            submitBtn.disabled = false;
        } else {
            submitBtn.classList.add('disabled');
            submitBtn.disabled = true;
        }
    }

    // Handle File Selection
    function handleFile(file) {
        if (file && file.type === 'application/pdf') {
            selectedFile = file;
            fileName.textContent = file.name;
            fileSize.textContent = `(${formatBytes(file.size)})`;
            
            dropZoneContent.classList.add('hidden');
            fileInfo.classList.remove('hidden');
            validateForm();
        } else {
            alert('Please select a valid PDF file.');
            resetFile();
        }
    }

    function resetFile() {
        selectedFile = null;
        fileInput.value = '';
        dropZoneContent.classList.remove('hidden');
        fileInfo.classList.add('hidden');
        validateForm();
    }

    // Dropzone Drag Events
    ['dragenter', 'dragover'].forEach(eventName => {
        dropZone.addEventListener(eventName, (e) => {
            e.preventDefault();
            e.stopPropagation();
            dropZone.classList.add('dragover');
        }, false);
    });

    ['dragleave', 'drop'].forEach(eventName => {
        dropZone.addEventListener(eventName, (e) => {
            e.preventDefault();
            e.stopPropagation();
            dropZone.classList.remove('dragover');
        }, false);
    });

    dropZone.addEventListener('drop', (e) => {
        const dt = e.dataTransfer;
        const files = dt.files;
        if (files.length > 0) {
            handleFile(files[0]);
        }
    });

    fileInput.addEventListener('change', (e) => {
        if (e.target.files.length > 0) {
            handleFile(e.target.files[0]);
        }
    });

    removeFileBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        resetFile();
    });

    keywordInput.addEventListener('input', validateForm);

    // Color Selector
    colorPills.forEach(pill => {
        pill.addEventListener('click', () => {
            colorPills.forEach(p => p.classList.remove('active'));
            pill.classList.add('active');
            colorInput.value = pill.getAttribute('data-color');
        });
    });

    // Logging helper
    function addLog(message, type = 'info') {
        const line = document.createElement('div');
        line.className = `log-line ${type}`;
        
        const timestamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        line.innerHTML = `<span style="color: var(--text-dark); margin-right: 0.5rem;">[${timestamp}]</span> ${message}`;
        
        consoleLogs.appendChild(line);
        consoleLogs.scrollTop = consoleLogs.scrollHeight;
    }

    // Simulated Progress steps helper
    function simulateProgress(targetVal, duration, stepText, logMsg = null, logType = 'info') {
        return new Promise((resolve) => {
            const startVal = parseFloat(progressFill.style.width);
            const range = targetVal - startVal;
            const startTime = performance.now();

            if (stepText) stepLabel.textContent = stepText;
            if (logMsg) addLog(logMsg, logType);

            function update(now) {
                const elapsed = now - startTime;
                const progress = Math.min(elapsed / duration, 1);
                const currentVal = startVal + (range * progress);
                
                progressFill.style.width = `${currentVal}%`;

                if (progress < 1) {
                    requestAnimationFrame(update);
                } else {
                    resolve();
                }
            }
            requestAnimationFrame(update);
        });
    }

    // Submit Redaction Request
    redactForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!selectedFile || !keywordInput.value.trim()) return;

        // Switch to Running State
        stateIdle.classList.add('hidden');
        stateSuccess.classList.add('hidden');
        stateRunning.classList.remove('hidden');
        consoleLogs.innerHTML = '';
        progressFill.style.width = '0%';

        addLog('Initiating redactor client sequence...', 'info');
        
        await simulateProgress(15, 600, 'Uploading document...', 'Uploading document to Aegis engine...', 'info');
        
        // Prepare API request payload
        const formData = new FormData();
        formData.append('file', selectedFile);
        formData.append('keyword', keywordInput.value.trim());
        formData.append('case_sensitive', caseSensitiveInput.checked);
        formData.append('ocr_images', ocrImagesInput.checked);
        formData.append('color', colorInput.value);

        const startTime = Date.now();
        
        // Start long simulated steps while fetching
        let apiCompleted = false;
        let apiResult = null;
        let apiError = null;

        // Fire API request in background
        fetch('/api/redact', {
            method: 'POST',
            body: formData
        })
        .then(response => response.json())
        .then(data => {
            apiCompleted = true;
            apiResult = data;
        })
        .catch(err => {
            apiCompleted = true;
            apiError = err;
        });

        // Run logs/progress sequences
        await simulateProgress(35, 1200, 'Analyzing Native Text...', 'Parsing PDF pages and layout structures...', 'info');
        addLog(`Searching native text structures for: "${keywordInput.value}"`, 'info');
        
        if (ocrImagesInput.checked) {
            await simulateProgress(55, 1500, 'Locating Embedded Images...', 'Scanning for raster objects and embedded logos...', 'info');
            await simulateProgress(75, 2500, 'Running OCR Engine...', 'Processing images using EasyOCR neural network...', 'info');
        } else {
            await simulateProgress(75, 1000, 'Skipping Image Scan...', 'Image scanning disabled by settings.', 'warning');
        }

        // Wait for API to resolve if it hasn't already
        while (!apiCompleted) {
            await new Promise(r => setTimeout(r, 200));
        }

        if (apiError || !apiResult || !apiResult.success) {
            const errorMsg = apiResult ? apiResult.error : (apiError.message || 'Unknown network error');
            addLog(`CRITICAL: Redaction failed - ${errorMsg}`, 'warning');
            stepLabel.textContent = 'Redaction Failed';
            stepLabel.style.color = 'var(--danger)';
            alert(`Error processing PDF: ${errorMsg}`);
            return;
        }

        // Finish up progress
        await simulateProgress(90, 600, 'Applying Redactions...', 'Injecting white/black color blocks and rebuilding document...', 'info');
        
        const data = apiResult;
        addLog(`Native text matches redacted: ${data.stats.native_matches}`, 'success');
        addLog(`Total images scanned: ${data.stats.images_processed}`, 'info');
        addLog(`Text matches redacted in images: ${data.stats.image_matches}`, 'success');
        
        await simulateProgress(100, 500, 'Finalizing Output...', 'PDF rebuilt. Cleaning temporary files...', 'info');
        
        addLog(`Redaction completed in ${data.stats.processing_time} seconds!`, 'success');

        // Allow some time to see the 100% completion log
        setTimeout(() => {
            // Update Stats in Success Panel
            statNative.textContent = data.stats.native_matches;
            statImages.textContent = data.stats.images_processed;
            statImageMatches.textContent = data.stats.image_matches;
            statTime.textContent = `${data.stats.processing_time}s`;

            // Set Download links & Previews
            downloadBtn.href = data.download_url;
            pdfPreview.src = data.download_url;

            // Switch to success UI
            stateRunning.classList.add('hidden');
            stateSuccess.classList.remove('hidden');
        }, 800);
    });

    // Reset View
    resetBtn.addEventListener('click', () => {
        stateSuccess.classList.add('hidden');
        stateIdle.classList.remove('hidden');
        
        // Reset preview src to clear resources
        pdfPreview.src = '';
        
        // Clear file input but keep settings
        resetFile();
    });
});
