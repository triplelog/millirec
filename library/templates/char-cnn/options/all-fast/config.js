// all-fast: digits, capitals and lowercase letters, the fast pair of networks
// 72.63% top-1 on strangers' letters and digits (EMNIST, 18,600 test images) (94.2% the likeliest of its own kind — digit, capital or lowercase), 20.01% escalated; 74.52% of the project's own writer's held-out drawings
window.MILLIREC_CNN = {
  "classes": "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz",
  "stages": [
    {
      "model": "all-tiny.bin",
      "head": "all-tiny.head.bin",
      "theta": 0.155
    },
    {
      "model": "all-base-p25.bin",
      "head": "all-base-p25.head.bin"
    }
  ],
  "kernel": "cnn-web.js"
}
