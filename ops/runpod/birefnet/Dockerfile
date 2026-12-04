FROM python:3.12-slim
ENV PYTHONUNBUFFERED=1 U2NET_HOME=/opt/models OMP_NUM_THREADS=4
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 && rm -rf /var/lib/apt/lists/*
COPY ops/runpod/birefnet/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
# Fetch and verify model through rembg during image build, not on every request.
RUN python -c "from rembg import new_session; new_session('birefnet-general', providers=['CPUExecutionProvider'])"
COPY ops/runpod/birefnet/handler.py ops/runpod/birefnet/test_handler.py .
RUN python -m unittest test_handler.py
CMD ["python","-u","handler.py"]
