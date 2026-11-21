// digits-fast: digits 0–9, the fast pair of networks
// 99.4% top-1 on strangers' digits (EMNIST, 3,000 test images), 5.03% escalated; 100% of the project's own writer's held-out drawings
window.MILLIREC_CNN = {
  "classes": "0123456789",
  "stages": [
    {
      "model": "digits-tiny.bin",
      "head": "digits-tiny.head.bin",
      "theta": 1.994
    },
    {
      "model": "digits-base-p25.bin",
      "head": "digits-base-p25.head.bin"
    }
  ],
  "kernel": "cnn-web.js"
}
