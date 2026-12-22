// fast: capital letters A–Z, the fast pair of networks
// 95.58% top-1 on strangers' capitals written with a pen (UJI, 20 writers, 1,040 drawings); 97.74% on scanned ones (EMNIST, 7,800 test images)
window.MILLIREC_CNN = {
  "classes": "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
  "stages": [
    {
      "model": "tiny.bin",
      "head": "tiny.head.bin",
      "theta": 2.436
    },
    {
      "model": "base-p25.bin",
      "head": "base-p25.head.bin"
    }
  ],
  "kernel": "cnn-web.js"
}
