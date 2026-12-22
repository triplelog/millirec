// digits-fast: digits 0–9, the fast pair of networks
// 98.75% top-1 on strangers' digits written with a pen (UJI, 20 writers, 400 drawings); 99.37% on scanned ones (EMNIST, 3,000 test images)
window.MILLIREC_CNN = {
  "classes": "0123456789",
  "stages": [
    {
      "model": "digits-tiny.bin",
      "head": "digits-tiny.head.bin",
      "theta": 5.901
    },
    {
      "model": "digits-base-p25.bin",
      "head": "digits-base-p25.head.bin"
    }
  ],
  "kernel": "cnn-web.js"
}
