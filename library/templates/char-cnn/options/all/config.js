// all: digits, capitals and lowercase letters, the accurate pair of networks
// 76.33% top-1 on strangers' letters and digits (EMNIST, 18,600 test images) (96.17% the likeliest of its own kind — digit, capital or lowercase), 59.98% escalated; 76.92% of the project's own writer's held-out drawings
window.MILLIREC_CNN = {
  "classes": "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz",
  "stages": [
    {
      "model": "all-tiny.bin",
      "head": "all-tiny.head.bin",
      "theta": 1.138
    },
    {
      "model": "all-base.q4.bin",
      "head": "all-base.head.bin"
    }
  ],
  "kernel": "cnn-web.js"
}
