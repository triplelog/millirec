// digits-small: digits 0–9, the smallest: one small network
// 99.07% top-1 on strangers' digits (EMNIST, 3,000 test images); 100% of the project's own writer's held-out drawings
window.MILLIREC_CNN = {
  "classes": "0123456789",
  "stages": [
    {
      "model": "digits-tiny-qat4.bin",
      "head": "digits-tiny-qat4.head.bin"
    }
  ]
}
