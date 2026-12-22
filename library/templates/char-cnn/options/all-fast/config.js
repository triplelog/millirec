// all-fast: digits, capitals and lowercase letters, the fast pair of networks
// 75.89% top-1 on strangers' letters and digits written with a pen (UJI, 20 writers, 2,480 drawings) (93.47% the likeliest of its own kind — digit, capital or lowercase); 72.37% on scanned ones (EMNIST, 18,600 test images) (94.73% the likeliest of its own kind — digit, capital or lowercase)
window.MILLIREC_CNN = {
  "classes": "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz",
  "stages": [
    {
      "model": "all-tiny.bin",
      "head": "all-tiny.head.bin",
      "theta": 0.392
    },
    {
      "model": "all-base-p25.bin",
      "head": "all-base-p25.head.bin"
    }
  ],
  "kernel": "cnn-web.js"
}
