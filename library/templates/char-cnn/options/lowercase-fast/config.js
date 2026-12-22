// lowercase-fast: lowercase letters a–z, the fast pair of networks
// 92.79% top-1 on strangers' lowercase letters written with a pen (UJI, 20 writers, 1,040 drawings); 91.87% on scanned ones (EMNIST, 7,800 test images)
window.MILLIREC_CNN = {
  "classes": "abcdefghijklmnopqrstuvwxyz",
  "stages": [
    {
      "model": "lowercase-tiny.bin",
      "head": "lowercase-tiny.head.bin",
      "theta": 0.724
    },
    {
      "model": "lowercase-base-p25.bin",
      "head": "lowercase-base-p25.head.bin"
    }
  ],
  "kernel": "cnn-web.js"
}
