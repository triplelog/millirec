// lowercase-small: lowercase letters a–z, the smallest: one small network
// 90.1% top-1 on strangers' lowercase letters written with a pen (UJI, 20 writers, 1,040 drawings); 89.56% on scanned ones (EMNIST, 7,800 test images)
window.MILLIREC_CNN = {
  "classes": "abcdefghijklmnopqrstuvwxyz",
  "stages": [
    {
      "model": "lowercase-tiny-qat4.q4.bin",
      "head": "lowercase-tiny-qat4.head.bin"
    }
  ]
}
