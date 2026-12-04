import logo from '../assets/img/logo.png'
import tabungDarah from '../assets/img/tabung-darah.jpg'
import penelitiPipet from '../assets/img/peneliti-pipet.jpg'
import kacaPetri from '../assets/img/kaca-petri.jpg'
import mikroskop from '../assets/img/mikroskop.jpg'
import patologi from '../assets/img/patologi.jpg'
import selSuperficial from '../assets/img/sel-superficial.jpg'
import selParabasal from '../assets/img/sel-parabasal.jpg'
import selDyskeratotic from '../assets/img/sel-dyskeratotic.jpg'
import gedungFkk from '../assets/img/gedung-fkk.jpg'
import rektorat from '../assets/img/rektorat.jpg'
import smear001 from '../assets/img/smear-001.jpg'
import smear002 from '../assets/img/smear-002.jpg'
import cell1 from '../assets/img/cell-1.jpg'
import cell2 from '../assets/img/cell-2.jpg'
import cell3 from '../assets/img/cell-3.jpg'
import cell4 from '../assets/img/cell-4.jpg'
import cell5 from '../assets/img/cell-5.jpg'
import cell6 from '../assets/img/cell-6.jpg'
import jenisSuperficial from '../assets/img/jenis-superficial.jpg'
import jenisParabasal from '../assets/img/jenis-parabasal.jpg'
import jenisMetaplastic from '../assets/img/jenis-metaplastic.jpg'
import jenisKoilo from '../assets/img/jenis-koilocytotic.jpg'
import jenisDysk from '../assets/img/jenis-dyskeratotic.jpg'
import thumbSuperficial from '../assets/img/jenis-superficial-thumb.jpg'
import thumbParabasal from '../assets/img/jenis-parabasal-thumb.jpg'
import thumbMetaplastic from '../assets/img/jenis-metaplastic-thumb.jpg'
import thumbKoilo from '../assets/img/jenis-koilocytotic-thumb.jpg'
import thumbDysk from '../assets/img/jenis-dyskeratotic-thumb.jpg'
import fitur1 from '../assets/img/fitur-1.png'
import fitur2 from '../assets/img/fitur-2.png'
import fitur3 from '../assets/img/fitur-3.png'
import fitur4 from '../assets/img/fitur-4.png'

/** Foto lapang pandang per jenis sel (SIPaKMeD) + crop close-up untuk thumbnail. */
export const jenis = {
  superficial: { full: jenisSuperficial, thumb: thumbSuperficial },
  parabasal: { full: jenisParabasal, thumb: thumbParabasal },
  metaplastic: { full: jenisMetaplastic, thumb: thumbMetaplastic },
  koilocytotic: { full: jenisKoilo, thumb: thumbKoilo },
  dyskeratotic: { full: jenisDysk, thumb: thumbDysk },
}

/** Tangkapan layar aplikasi (mockup laptop) untuk bagian Fitur di landing. */
export const fitur = [fitur1, fitur2, fitur3, fitur4]

export const img = {
  logo,
  tabungDarah,
  penelitiPipet,
  kacaPetri,
  mikroskop,
  patologi,
  selSuperficial,
  selParabasal,
  selDyskeratotic,
  gedungFkk,
  rektorat,
  smear001,
  smear002,
}

/** Crop sel 80×80 contoh (dipotong dari gambar 001.bmp SIPaKMeD). */
export const cells = {
  koilo: cell1,
  superficial: cell2,
  dysk: cell3,
  parabasal: cell4,
  meta: cell5,
  extra: cell6,
}
