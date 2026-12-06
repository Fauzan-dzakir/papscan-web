const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
export const BULAN_PANJANG = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']

/** '6 Des 2026, 14.05' (format yang sama dengan label tanggal dari server). */
export function dateTimeLabel(d = new Date()) {
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return `${d.getDate()} ${BULAN[d.getMonth()]} ${d.getFullYear()}, ${hh}.${mm}`
}

/** Angka YYYYMMDD seperti `dateSort` dari server. */
export const dateSortOf = (d: Date) => d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate()

/** Pilihan periode riwayat relatif terhadap hari ini: bulan ini, bulan lalu, 3 bulan terakhir, semua waktu. */
export function recentPeriods(now = new Date()) {
  const month = (offset: number) => new Date(now.getFullYear(), now.getMonth() - offset, 1)
  const monthEnd = (offset: number) => new Date(now.getFullYear(), now.getMonth() - offset + 1, 0)
  const name = (d: Date) => `${BULAN_PANJANG[d.getMonth()]} ${d.getFullYear()}`
  return [
    { label: name(month(0)), from: dateSortOf(month(0)), to: dateSortOf(monthEnd(0)) },
    { label: name(month(1)), from: dateSortOf(month(1)), to: dateSortOf(monthEnd(1)) },
    { label: '3 bulan terakhir', from: dateSortOf(month(2)), to: 99999999 },
    { label: 'Semua waktu', from: 0, to: 99999999 },
  ]
}
