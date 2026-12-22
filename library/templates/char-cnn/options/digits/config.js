// digits: digits 0–9, the accurate pair of networks
// 99% top-1 on strangers' digits written with a pen (UJI, 20 writers, 400 drawings); 99.53% on scanned ones (EMNIST, 3,000 test images)
window.MILLIREC_CNN = {
  "classes": "0123456789",
  "stages": [
    {
      "model": "digits-tiny.bin",
      "head": "digits-tiny.head.bin",
      "theta": 7.578
    },
    {
      "model": "digits-base.q4.bin",
      "head": "digits-base.head.bin"
    }
  ],
  "kernel": "cnn-web.js"
}
