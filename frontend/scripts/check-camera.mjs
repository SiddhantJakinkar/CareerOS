// Opt-in, real-device test. No fake media flags, page network, audio, screenshots or recordings.
import { chromium } from '@playwright/test';

const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const origin = 'http://127.0.0.1';
  await context.grantPermissions(['camera'], { origin });
  await context.route('**/*', route => route.request().url() === origin + '/'
    ? route.fulfill({ contentType: 'text/html', body: '<video muted playsinline></video>' })
    : route.abort());
  const page = await context.newPage();
  await page.goto(origin);
  const result = await page.evaluate(async () => {
    const video = document.querySelector('video');
    const report = { cameras: 0, frames: 0, stopped: false };
    let stream;
    const deadline = new Promise((_, reject) => setTimeout(() => reject(new DOMException('Timeout', 'TimeoutError')), 15000));
    try {
      const inputs = await navigator.mediaDevices.enumerateDevices();
      const cameras = inputs.filter(item => item.kind === 'videoinput');
      report.cameras = cameras.length;
      const virtual = /virtual|obs studio|manycam|snap camera|droidcam|fake|screen capture/i;
      const preferred = cameras.find(item => item.label && !virtual.test(item.label));
      const videoConstraints = { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } };
      if (preferred) videoConstraints.deviceId = { exact: preferred.deviceId };
      stream = await Promise.race([navigator.mediaDevices.getUserMedia({ video: videoConstraints, audio: false }), deadline]);
      const [track] = stream.getVideoTracks();
      report.virtualLabel = virtual.test(track.label);
      report.audioTracks = stream.getAudioTracks().length;
      video.srcObject = stream;
      await Promise.race([video.play(), deadline]);
      let last = -1;
      while (report.frames < 5) {
        const meta = await Promise.race([new Promise(resolve => video.requestVideoFrameCallback((_, data) => resolve(data))), deadline]);
        if (meta.mediaTime > last) report.frames++;
        last = meta.mediaTime;
      }
      report.width = video.videoWidth;
      report.height = video.videoHeight;
      report.live = track.readyState === 'live' && !track.muted;
    } catch (error) {
      report.error = error.name;
    } finally {
      stream?.getTracks().forEach(track => track.stop());
      video.srcObject = null;
      report.stopped = !!stream && stream.getTracks().every(track => track.readyState === 'ended');
    }
    return report;
  });
  console.log(JSON.stringify(result));
  if (!result.live || !result.stopped || !result.width || !result.height || result.virtualLabel || result.audioTracks !== 0) process.exitCode = 1;
} finally {
  await browser.close();
}
