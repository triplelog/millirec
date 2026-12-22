// all: digits, capitals and lowercase letters, the accurate pair of networks
// 78.47% top-1 on strangers' letters and digits written with a pen (UJI, 20 writers, 2,480 drawings) (95.65% the likeliest of its own kind — digit, capital or lowercase); 76% on scanned ones (EMNIST, 18,600 test images) (96.38% the likeliest of its own kind — digit, capital or lowercase)
window.MILLIREC_CNN = {
  "classes": "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz",
  "stages": [
    {
      "model": "all-tiny.bin",
      "head": "all-tiny.head.bin",
      "theta": 2.155
    },
    {
      "model": "all-base.q4.bin",
      "head": "all-base.head.bin"
    }
  ],
  "kernel": "cnn-web.js"
}
