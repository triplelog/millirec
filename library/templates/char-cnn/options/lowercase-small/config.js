// lowercase-small: lowercase letters a–z, the smallest: one small network
// 89.68% top-1 on strangers' lowercase (EMNIST, 7,800 test images); 94.79% of the project's own writer's held-out drawings
window.MILLIREC_CNN = {
  "classes": "abcdefghijklmnopqrstuvwxyz",
  "stages": [
    {
      "model": "lowercase-tiny-qat4.bin",
      "head": "lowercase-tiny-qat4.head.bin"
    }
  ]
}
