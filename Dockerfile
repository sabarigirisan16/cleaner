# Use an official Python runtime as a parent image
FROM python:3.10-slim

# Set environment variables
ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1

# Install system dependencies required for OpenCV and EasyOCR
RUN apt-get update && apt-get install -y --no-install-recommends \
    libgl1 \
    libglib2.0-0 \
    libgomp1 \
    && rm -rf /var/lib/apt/lists/*

# Set the working directory in the container
WORKDIR /app

# Copy only requirements first to leverage Docker cache
COPY requirements.txt /app/

# Install python packages
RUN pip install --no-cache-dir --upgrade pip && \
    pip install --no-cache-dir -r requirements.txt

# Pre-download the EasyOCR models during the build phase
# This ensures faster container startup and first-run times, and offline capabilities.
RUN python3 -c "import easyocr; reader = easyocr.Reader(['en'], gpu=False)"

# Copy the rest of the application files
COPY . /app/

# Create folders for uploads and outputs
RUN mkdir -p /app/static/uploads /app/static/output

# Expose port 8000
EXPOSE 8000

# Run Flask application
CMD ["python3", "app.py"]
