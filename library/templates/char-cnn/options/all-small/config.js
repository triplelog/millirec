// all-small: digits, capitals and lowercase letters, the smallest: one small network
// 69.98% top-1 on strangers' letters and digits (EMNIST, 18,600 test images) (84.98% if a letter's case does not matter); 71.15% of the project's own writer's held-out drawings
window.MILLIREC_CNN = {
  "classes": "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz",
  "stages": [
    {
      "model": "all-tiny-qat4.bin",
      "head": "all-tiny-qat4.head.bin"
    }
  ]
}
