// lowercase-fast: lowercase letters a–z, the fast pair of networks
// 91.33% top-1 on strangers' lowercase (EMNIST, 7,800 test images), 4.99% escalated; 100% of the project's own writer's held-out drawings
window.MILLIREC_CNN = {
  "classes": "abcdefghijklmnopqrstuvwxyz",
  "stages": [
    {
      "model": "lowercase-tiny.bin",
      "head": "lowercase-tiny.head.bin",
      "theta": 0.327
    },
    {
      "model": "lowercase-base-p25.bin",
      "head": "lowercase-base-p25.head.bin"
    }
  ],
  "kernel": "cnn-web.js"
}
