// accurate: capital letters A–Z, the accurate pair of networks
// 96.15% top-1 on strangers' capitals written with a pen (UJI, 20 writers, 1,040 drawings); 98.37% on scanned ones (EMNIST, 7,800 test images)
window.MILLIREC_CNN = {
  "classes": "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
  "stages": [
    {
      "model": "tiny.bin",
      "head": "tiny.head.bin",
      "theta": 5.33
    },
    {
      "model": "base.q4.bin",
      "head": "base.head.bin"
    }
  ],
  "kernel": "cnn-web.js"
}
