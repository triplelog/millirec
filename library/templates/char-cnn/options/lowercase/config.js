// lowercase: lowercase letters a–z, the accurate pair of networks
// 94.42% top-1 on strangers' lowercase letters written with a pen (UJI, 20 writers, 1,040 drawings); 93.64% on scanned ones (EMNIST, 7,800 test images)
window.MILLIREC_CNN = {
  "classes": "abcdefghijklmnopqrstuvwxyz",
  "stages": [
    {
      "model": "lowercase-tiny.bin",
      "head": "lowercase-tiny.head.bin",
      "theta": 2.166
    },
    {
      "model": "lowercase-base.q4.bin",
      "head": "lowercase-base.head.bin"
    }
  ],
  "kernel": "cnn-web.js"
}
