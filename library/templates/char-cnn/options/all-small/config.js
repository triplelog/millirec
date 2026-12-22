// all-small: digits, capitals and lowercase letters, the smallest: one small network
// 73.19% top-1 on strangers' letters and digits written with a pen (UJI, 20 writers, 2,480 drawings) (91.98% the likeliest of its own kind — digit, capital or lowercase); 68.82% on scanned ones (EMNIST, 18,600 test images) (93.61% the likeliest of its own kind — digit, capital or lowercase)
window.MILLIREC_CNN = {
  "classes": "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz",
  "stages": [
    {
      "model": "all-tiny-qat4.q4.bin",
      "head": "all-tiny-qat4.head.bin"
    }
  ]
}
