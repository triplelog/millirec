// digits-small: digits 0–9, the smallest: one small network
// 98.75% top-1 on strangers' digits written with a pen (UJI, 20 writers, 400 drawings); 98.8% on scanned ones (EMNIST, 3,000 test images)
window.MILLIREC_CNN = {
  "classes": "0123456789",
  "stages": [
    {
      "model": "digits-tiny-qat4.q4.bin",
      "head": "digits-tiny-qat4.head.bin"
    }
  ]
}
