// small: capital letters A–Z, the smallest: one small network
// 94.42% top-1 on strangers' capitals written with a pen (UJI, 20 writers, 1,040 drawings); 96.35% on scanned ones (EMNIST, 7,800 test images)
window.MILLIREC_CNN = {
  "classes": "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
  "stages": [
    {
      "model": "tiny.q4.bin",
      "head": "tiny.head.bin"
    }
  ]
}
