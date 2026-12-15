-- Kode Kemendagri adm1-adm4 + URL Wikipedia desa. Nama 5 desa ikut ejaan file.
ALTER TABLE `regions` ADD `adm1_code` text;
--> statement-breakpoint
ALTER TABLE `regions` ADD `adm2_code` text;
--> statement-breakpoint
ALTER TABLE `regions` ADD `adm3_code` text;
--> statement-breakpoint
ALTER TABLE `regions` ADD `adm4_code` text;
--> statement-breakpoint
ALTER TABLE `regions` ADD `wikipedia_url` text;
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.01', `adm4_code` = NULL, `wikipedia_url` = NULL, `name` = 'Sambas' WHERE `slug` = 'sambas';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.02', `adm4_code` = NULL, `wikipedia_url` = NULL, `name` = 'Teluk Keramat' WHERE `slug` = 'teluk-keramat';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.15', `adm4_code` = NULL, `wikipedia_url` = NULL, `name` = 'Sebawi' WHERE `slug` = 'sebawi';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.06', `adm4_code` = NULL, `wikipedia_url` = NULL, `name` = 'Sejangkung' WHERE `slug` = 'sejangkung';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.14', `adm4_code` = NULL, `wikipedia_url` = NULL, `name` = 'Sajad' WHERE `slug` = 'sajad';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.03', `adm4_code` = NULL, `wikipedia_url` = NULL, `name` = 'Jawai' WHERE `slug` = 'jawai';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.16', `adm4_code` = NULL, `wikipedia_url` = NULL, `name` = 'Jawai Selatan' WHERE `slug` = 'jawai-selatan';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.04', `adm4_code` = NULL, `wikipedia_url` = NULL, `name` = 'Tebas' WHERE `slug` = 'tebas';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.12', `adm4_code` = NULL, `wikipedia_url` = NULL, `name` = 'Tekarang' WHERE `slug` = 'tekarang';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.05', `adm4_code` = NULL, `wikipedia_url` = NULL, `name` = 'Pemangkat' WHERE `slug` = 'pemangkat';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.13', `adm4_code` = NULL, `wikipedia_url` = NULL, `name` = 'Semparuk' WHERE `slug` = 'semparuk';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.18', `adm4_code` = NULL, `wikipedia_url` = NULL, `name` = 'Salatiga' WHERE `slug` = 'salatiga';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.10', `adm4_code` = NULL, `wikipedia_url` = NULL, `name` = 'Subah' WHERE `slug` = 'subah';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.07', `adm4_code` = NULL, `wikipedia_url` = NULL, `name` = 'Selakau' WHERE `slug` = 'selakau';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.19', `adm4_code` = NULL, `wikipedia_url` = NULL, `name` = 'Selakau Timur' WHERE `slug` = 'selakau-timur';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.11', `adm4_code` = NULL, `wikipedia_url` = NULL, `name` = 'Galing' WHERE `slug` = 'galing';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.17', `adm4_code` = NULL, `wikipedia_url` = NULL, `name` = 'Tangaran' WHERE `slug` = 'tangaran';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.08', `adm4_code` = NULL, `wikipedia_url` = NULL, `name` = 'Paloh' WHERE `slug` = 'paloh';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.09', `adm4_code` = NULL, `wikipedia_url` = NULL, `name` = 'Sajingan Besar' WHERE `slug` = 'sajingan-besar';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.07', `adm4_code` = '61.01.07.2001', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Semelagi_Besar,_Selakau,_Sambas', `name` = 'Semelagi Besar' WHERE `slug` = 'selakau/semelagi-besar';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.07', `adm4_code` = '61.01.07.2002', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Sungai_Daun,_Selakau,_Sambas', `name` = 'Sungai Daun' WHERE `slug` = 'selakau/sungai-daun';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.07', `adm4_code` = '61.01.07.2003', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Sungai_Rusa,_Selakau,_Sambas', `name` = 'Sungai Rusa' WHERE `slug` = 'selakau/sungai-rusa';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.07', `adm4_code` = '61.01.07.2013', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Pangkalan_Bemban,_Selakau,_Sambas', `name` = 'Pangkalan Bemban' WHERE `slug` = 'selakau/pangkalan-bemban';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.07', `adm4_code` = '61.01.07.2004', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Sungai_Nyirih,_Selakau,_Sambas', `name` = 'Sungai Nyirih' WHERE `slug` = 'selakau/sungai-nyirih';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.07', `adm4_code` = '61.01.07.2005', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Kuala,_Selakau,_Sambas', `name` = 'Kuala' WHERE `slug` = 'selakau/kuala';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.07', `adm4_code` = '61.01.07.2006', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Parit_Baru,_Selakau,_Sambas', `name` = 'Parit Baru' WHERE `slug` = 'selakau/parit-baru';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.07', `adm4_code` = '61.01.07.2007', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Twi_Mentibar,_Selakau,_Sambas', `name` = 'Twi Mentibar' WHERE `slug` = 'selakau/twi-mentibar';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.07', `adm4_code` = '61.01.07.2008', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Bentunai,_Selakau,_Sambas', `name` = 'Bentunai' WHERE `slug` = 'selakau/bentunai';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.07', `adm4_code` = '61.01.07.2014', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Parit_Kongsi,_Selakau,_Sambas', `name` = 'Parit Kongsi' WHERE `slug` = 'selakau/parit-kongsi';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.07', `adm4_code` = '61.01.07.2015', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Gayung_Bersambut,_Selakau,_Sambas', `name` = 'Gayung Bersambut' WHERE `slug` = 'selakau/gayung-bersambut';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.19', `adm4_code` = '61.01.19.2001', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Gelik,_Selakau_Timur,_Sambas', `name` = 'Gelik' WHERE `slug` = 'selakau-timur/gelik';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.19', `adm4_code` = '61.01.19.2002', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Seranggam,_Selakau_Timur,_Sambas', `name` = 'Seranggam' WHERE `slug` = 'selakau-timur/seranggam';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.19', `adm4_code` = '61.01.19.2003', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Selakau_Tua,_Selakau_Timur,_Sambas', `name` = 'Selakau Tua' WHERE `slug` = 'selakau-timur/selakau-tua';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.19', `adm4_code` = '61.01.19.2004', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Buduk_Sempadang,_Selakau_Timur,_Sambas', `name` = 'Buduk Sempadang' WHERE `slug` = 'selakau-timur/buduk-sempadang';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.05', `adm4_code` = '61.01.05.2013', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Perapakan,_Pemangkat,_Sambas', `name` = 'Perapakan' WHERE `slug` = 'pemangkat/perapakan';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.05', `adm4_code` = '61.01.05.2005', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Jelutung,_Pemangkat,_Sambas', `name` = 'Jelutung' WHERE `slug` = 'pemangkat/jelutung';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.05', `adm4_code` = '61.01.05.2002', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Harapan,_Pemangkat,_Sambas', `name` = 'Harapan' WHERE `slug` = 'pemangkat/harapan';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.05', `adm4_code` = '61.01.05.2003', `wikipedia_url` = NULL, `name` = 'Penjajap' WHERE `slug` = 'pemangkat/penjajap';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.05', `adm4_code` = '61.01.05.2001', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Pemangkat_Kota,_Pemangkat,_Sambas', `name` = 'Pemangkat Kota' WHERE `slug` = 'pemangkat/pemangkat-kota';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.05', `adm4_code` = '61.01.05.2016', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Sebatuan,_Pemangkat,_Sambas', `name` = 'Sebatuan' WHERE `slug` = 'pemangkat/sebatuan';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.05', `adm4_code` = '61.01.05.2017', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Gugah_Sejahtera,_Pemangkat,_Sambas', `name` = 'Gugah Sejahtera' WHERE `slug` = 'pemangkat/gugah-sejahtera';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.05', `adm4_code` = '61.01.05.2018', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Lonam,_Pemangkat,_Sambas', `name` = 'Lonam' WHERE `slug` = 'pemangkat/lonam';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.13', `adm4_code` = '61.01.13.2005', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Seburing,_Semparuk,_Sambas', `name` = 'Seburing' WHERE `slug` = 'semparuk/seburing';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.13', `adm4_code` = '61.01.13.2004', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Sepadu,_Semparuk,_Sambas', `name` = 'Sepadu' WHERE `slug` = 'semparuk/sepadu';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.13', `adm4_code` = '61.01.13.2003', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Sepinggan,_Semparuk,_Sambas', `name` = 'Sepinggan' WHERE `slug` = 'semparuk/sepinggan';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.13', `adm4_code` = '61.01.13.2002', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Semparuk,_Semparuk,_Sambas', `name` = 'Semparuk' WHERE `slug` = 'semparuk/semparuk';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.13', `adm4_code` = '61.01.13.2001', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Singaraya,_Semparuk,_Sambas', `name` = 'Singaraya' WHERE `slug` = 'semparuk/singaraya';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.18', `adm4_code` = '61.01.18.2001', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Parit_Baru,_Salatiga,_Sambas', `name` = 'Parit Baru' WHERE `slug` = 'salatiga/parit-baru';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.18', `adm4_code` = '61.01.18.2005', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Salatiga,_Salatiga,_Sambas', `name` = 'Salatiga' WHERE `slug` = 'salatiga/salatiga';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.18', `adm4_code` = '61.01.18.2002', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Sungai_Toman,_Salatiga,_Sambas', `name` = 'Sungai Toman' WHERE `slug` = 'salatiga/sungai-toman';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.18', `adm4_code` = '61.01.18.2004', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Serumpun,_Salatiga,_Sambas', `name` = 'Serumpun' WHERE `slug` = 'salatiga/serumpun';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.18', `adm4_code` = '61.01.18.2003', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Serunai,_Salatiga,_Sambas', `name` = 'Serunai' WHERE `slug` = 'salatiga/serunai';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.04', `adm4_code` = '61.01.04.2023', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Seiret_Ayon,_Tebas,_Sambas', `name` = 'Seret Ayon' WHERE `slug` = 'tebas/seret-ayon';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.04', `adm4_code` = '61.01.04.2022', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Maribas,_Tebas,_Sambas', `name` = 'Maribas' WHERE `slug` = 'tebas/maribas';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.04', `adm4_code` = '61.01.04.2016', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Batu_Makjage,_Tebas,_Sambas', `name` = 'Batu Makjage' WHERE `slug` = 'tebas/batu-makjage';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.04', `adm4_code` = '61.01.04.2018', `wikipedia_url` = NULL, `name` = 'Bukit Sigoler' WHERE `slug` = 'tebas/bukit-sigoler';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.04', `adm4_code` = '61.01.04.2017', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Serindang,_Tebas,_Sambas', `name` = 'Serindang' WHERE `slug` = 'tebas/serindang';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.04', `adm4_code` = '61.01.04.2019', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Matang_Labong,_Tebas,_Sambas', `name` = 'Matang Labong' WHERE `slug` = 'tebas/matang-labong';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.04', `adm4_code` = '61.01.04.2020', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Maktangguk,_Tebas,_Sambas', `name` = 'Maktangguk' WHERE `slug` = 'tebas/mak-tangguk';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.04', `adm4_code` = '61.01.04.2011', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Segedong,_Tebas,_Sambas', `name` = 'Segedong' WHERE `slug` = 'tebas/segedong';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.04', `adm4_code` = '61.01.04.2010', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Pusaka,_Tebas,_Sambas', `name` = 'Pusaka' WHERE `slug` = 'tebas/pusaka';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.04', `adm4_code` = '61.01.04.2009', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Mensere,_Tebas,_Sambas', `name` = 'Mensere' WHERE `slug` = 'tebas/mensere';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.04', `adm4_code` = '61.01.04.2012', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Sungai_Kelambu,_Tebas,_Sambas', `name` = 'Sungai Kelambu' WHERE `slug` = 'tebas/sungai-kelambu';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.04', `adm4_code` = '61.01.04.2013', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Serumpun_Buluh,_Tebas,_Sambas', `name` = 'Serumpun Buluh' WHERE `slug` = 'tebas/serumpun-buluh';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.04', `adm4_code` = '61.01.04.2014', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Pangkalan_Kongsi,_Tebas,_Sambas', `name` = 'Pangkalan Kongsi' WHERE `slug` = 'tebas/pangkalan-kongsi';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.04', `adm4_code` = '61.01.04.2015', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Dungun_Perapakan,_Tebas,_Sambas', `name` = 'Dungun Perapakan' WHERE `slug` = 'tebas/dungun-perapakan';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.04', `adm4_code` = '61.01.04.2002', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Tebas_Sungai,_Tebas,_Sambas', `name` = 'Tebas Sungai' WHERE `slug` = 'tebas/tebas-sungai';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.04', `adm4_code` = '61.01.04.2006', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Sejiram,_Tebas,_Sambas', `name` = 'Sejiram' WHERE `slug` = 'tebas/sejiram';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.04', `adm4_code` = '61.01.04.2005', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Seberkat,_Tebas,_Sambas', `name` = 'Seberkat' WHERE `slug` = 'tebas/seberkat';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.04', `adm4_code` = '61.01.04.2003', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Sempalai,_Tebas,_Sambas', `name` = 'Sempalai' WHERE `slug` = 'tebas/sempalai';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.04', `adm4_code` = '61.01.04.2004', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Bekut,_Tebas,_Sambas', `name` = 'Bekut' WHERE `slug` = 'tebas/bekut';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.04', `adm4_code` = '61.01.04.2007', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Makrampai,_Tebas,_Sambas', `name` = 'Makrampai' WHERE `slug` = 'tebas/mak-rampai';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.04', `adm4_code` = '61.01.04.2001', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Tebas_Kuala,_Tebas,_Sambas', `name` = 'Tebas Kuala' WHERE `slug` = 'tebas/tebas-kuala';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.04', `adm4_code` = '61.01.04.2008', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Mekar_Sekuntum,_Tebas,_Sambas', `name` = 'Mekar Sekuntum' WHERE `slug` = 'tebas/mekar-sekuntum';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.04', `adm4_code` = '61.01.04.2021', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Segarau_Parit,_Tebas,_Sambas', `name` = 'Segarau Parit' WHERE `slug` = 'tebas/segarau-parit';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.12', `adm4_code` = '61.01.12.2007', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Matang_Segarau,_Tekarang,_Sambas', `name` = 'Matang Segarau' WHERE `slug` = 'tekarang/matang-segarau';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.12', `adm4_code` = '61.01.12.2005', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Rambayan,_Tekarang,_Sambas', `name` = 'Rambayan' WHERE `slug` = 'tekarang/rambayan';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.12', `adm4_code` = '61.01.12.2004', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Sari_Makmur,_Tekarang,_Sambas', `name` = 'Sari Makmur' WHERE `slug` = 'tekarang/sari-makmur';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.12', `adm4_code` = '61.01.12.2001', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Tekarang,_Tekarang,_Sambas', `name` = 'Tekarang' WHERE `slug` = 'tekarang/tekarang';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.12', `adm4_code` = '61.01.12.2006', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Sempadian,_Tekarang,_Sambas', `name` = 'Sempadian' WHERE `slug` = 'tekarang/sempadian';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.12', `adm4_code` = '61.01.12.2003', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Cepala,_Tekarang,_Sambas', `name` = 'Cepala' WHERE `slug` = 'tekarang/cepala';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.12', `adm4_code` = '61.01.12.2002', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Merubung,_Tekarang,_Sambas', `name` = 'Merubung' WHERE `slug` = 'tekarang/merubung';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.01', `adm4_code` = '61.01.01.2015', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Sungai_Rambah,_Sambas,_Sambas', `name` = 'Sungai Rambah' WHERE `slug` = 'sambas/sungai-rambah';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.01', `adm4_code` = '61.01.01.2023', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Gapura,_Sambas,_Sambas', `name` = 'Gapura' WHERE `slug` = 'sambas/gapura';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.01', `adm4_code` = '61.01.01.2012', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Kartiasa,_Sambas,_Sambas', `name` = 'Kartiasa' WHERE `slug` = 'sambas/kartiasa';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.01', `adm4_code` = '61.01.01.2013', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Saing_Rambi,_Sambas,_Sambas', `name` = 'Saing Rambi' WHERE `slug` = 'sambas/saing-rambi';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.01', `adm4_code` = '61.01.01.2014', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Lumbang,_Sambas,_Sambas', `name` = 'Lumbang' WHERE `slug` = 'sambas/lumbang';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.01', `adm4_code` = '61.01.01.2006', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Durian,_Sambas,_Sambas', `name` = 'Durian' WHERE `slug` = 'sambas/durian';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.01', `adm4_code` = '61.01.01.2005', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Pasar_Melayu,_Sambas,_Sambas', `name` = 'Pasar Melayu' WHERE `slug` = 'sambas/pasar-melayu';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.01', `adm4_code` = '61.01.01.2004', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Pendawan,_Sambas,_Sambas', `name` = 'Pendawan' WHERE `slug` = 'sambas/pendawan';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.01', `adm4_code` = '61.01.01.2003', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Tanjung_Bugis,_Sambas,_Sambas', `name` = 'Tanjung Bugis' WHERE `slug` = 'sambas/tanjung-bugis';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.01', `adm4_code` = '61.01.01.2002', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Lubuk_Dagang,_Sambas,_Sambas', `name` = 'Lubuk Dagang' WHERE `slug` = 'sambas/lubuk-dagang';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.01', `adm4_code` = '61.01.01.2001', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Dalam_Kaum,_Sambas,_Sambas', `name` = 'Dalam Kaum' WHERE `slug` = 'sambas/dalam-kaum';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.01', `adm4_code` = '61.01.01.2010', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Tanjung_Mekar,_Sambas,_Sambas', `name` = 'Tanjung Mekar' WHERE `slug` = 'sambas/tanjung-mekar';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.01', `adm4_code` = '61.01.01.2009', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Tumuk_Manggis,_Sambas,_Sambas', `name` = 'Tumuk Manggis' WHERE `slug` = 'sambas/tumuk-manggis';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.01', `adm4_code` = '61.01.01.2008', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Jagur,_Sambas,_Sambas', `name` = 'Jagur' WHERE `slug` = 'sambas/jagur';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.01', `adm4_code` = '61.01.01.2007', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Lorong,_Sambas,_Sambas', `name` = 'Lorong' WHERE `slug` = 'sambas/lorong';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.01', `adm4_code` = '61.01.01.2011', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Sebayan,_Sambas,_Sambas', `name` = 'Sebayan' WHERE `slug` = 'sambas/sebayan';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.01', `adm4_code` = '61.01.01.2024', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Sumber_Harapan,_Sambas,_Sambas', `name` = 'Sumber Harapan' WHERE `slug` = 'sambas/sumber-harapan';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.01', `adm4_code` = '61.01.01.2029', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Semangau,_Sambas,_Sambas', `name` = 'Semangau' WHERE `slug` = 'sambas/semangau';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.10', `adm4_code` = '61.01.10.2005', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Tebuah_Elok,_Subah,_Sambas', `name` = 'Tebuah Elok' WHERE `slug` = 'subah/tebuah-elok';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.10', `adm4_code` = '61.01.10.2010', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Mensade,_Subah,_Sambas', `name` = 'Mensade' WHERE `slug` = 'subah/mensade';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.10', `adm4_code` = '61.01.10.2002', `wikipedia_url` = NULL, `name` = 'Sungai Sapa''' WHERE `slug` = 'subah/sungai-sapa';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.10', `adm4_code` = '61.01.10.2009', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Sempurna,_Subah,_Sambas', `name` = 'Sempurna' WHERE `slug` = 'subah/sempurna';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.10', `adm4_code` = '61.01.10.2007', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Bukit_Mulya,_Subah,_Sambas', `name` = 'Bukit Mulya' WHERE `slug` = 'subah/bukit-mulya';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.10', `adm4_code` = '61.01.10.2006', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Sungai_Deden,_Subah,_Sambas', `name` = 'Sungai Deden' WHERE `slug` = 'subah/sungai-deden';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.10', `adm4_code` = '61.01.10.2004', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Sabung,_Subah,_Sambas', `name` = 'Sabung' WHERE `slug` = 'subah/sabung';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.10', `adm4_code` = '61.01.10.2008', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Mukti_Raharja,_Subah,_Sambas', `name` = 'Mukti Raharja' WHERE `slug` = 'subah/mukti-raharja';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.10', `adm4_code` = '61.01.10.2011', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Karaban_Jaya,_Subah,_Sambas', `name` = 'Karaban Jaya' WHERE `slug` = 'subah/karaban-jaya';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.10', `adm4_code` = '61.01.10.2001', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Balai_Gemuruh,_Subah,_Sambas', `name` = 'Balai Gemuruh' WHERE `slug` = 'subah/balai-gemuruh';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.10', `adm4_code` = '61.01.10.2003', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Madak,_Subah,_Sambas', `name` = 'Madak' WHERE `slug` = 'subah/madak';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.10', `adm4_code` = '61.01.10.2012', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Arga_Pura,_Subah,_Sambas', `name` = 'Arga Pura' WHERE `slug` = 'subah/arga-pura';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.10', `adm4_code` = '61.01.10.2013', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Sapak_Hulu_Trans,_Subah,_Sambas', `name` = 'Sapak Hulu Trans' WHERE `slug` = 'subah/sapak-hulu-trans';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.15', `adm4_code` = '61.01.15.2003', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Sebawi,_Sebawi,_Sambas', `name` = 'Sebawi' WHERE `slug` = 'sebawi/sebawi';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.15', `adm4_code` = '61.01.15.2006', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Sempalai_Sebedang,_Sebawi,_Sambas', `name` = 'Sempalai Sebedang' WHERE `slug` = 'sebawi/sempelai-sebedang';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.15', `adm4_code` = '61.01.15.2004', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Sepuk_Tanjung,_Sebawi,_Sambas', `name` = 'Sepuk Tanjung' WHERE `slug` = 'sebawi/sepuk-tanjung';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.15', `adm4_code` = '61.01.15.2005', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Sebangun,_Sebawi,_Sambas', `name` = 'Sebangun' WHERE `slug` = 'sebawi/sebangun';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.15', `adm4_code` = '61.01.15.2007', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Tempatan,_Sebawi,_Sambas', `name` = 'Tempatan' WHERE `slug` = 'sebawi/tempatan';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.15', `adm4_code` = '61.01.15.2002', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Tebing_Batu,_Sebawi,_Sambas', `name` = 'Tebing Batu' WHERE `slug` = 'sebawi/tebing-batu';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.15', `adm4_code` = '61.01.15.2001', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Rantau_Panjang,_Sebawi,_Sambas', `name` = 'Rantau Panjang' WHERE `slug` = 'sebawi/rantau-panjang';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.14', `adm4_code` = '61.01.14.2001', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Jirak,_Sajad,_Sambas', `name` = 'Jirak' WHERE `slug` = 'sajad/jirak';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.14', `adm4_code` = '61.01.14.2002', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Tengguli,_Sajad,_Sambas', `name` = 'Tengguli' WHERE `slug` = 'sajad/tengguli';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.14', `adm4_code` = '61.01.14.2003', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Mekar_Jaya,_Sajad,_Sambas', `name` = 'Mekar Jaya' WHERE `slug` = 'sajad/mekar-jaya';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.14', `adm4_code` = '61.01.14.2004', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Beringin,_Sajad,_Sambas', `name` = 'Beringin' WHERE `slug` = 'sajad/beringin';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.03', `adm4_code` = '61.01.03.2011', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Dungun_Laut,_Jawai,_Sambas', `name` = 'Dungun Laut' WHERE `slug` = 'jawai/dungun-laut';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.03', `adm4_code` = '61.01.03.2010', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Sentebang,_Jawai,_Sambas', `name` = 'Sentebang' WHERE `slug` = 'jawai/sentebang';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.03', `adm4_code` = '61.01.03.2009', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Sungai_Nyirih,_Jawai,_Sambas', `name` = 'Sungai Nyirih' WHERE `slug` = 'jawai/sungai-nyirih';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.03', `adm4_code` = '61.01.03.2008', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Bakau,_Jawai,_Sambas', `name` = 'Bakau' WHERE `slug` = 'jawai/bakau';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.03', `adm4_code` = '61.01.03.2007', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Parit_Setia,_Jawai,_Sambas', `name` = 'Parit Setia' WHERE `slug` = 'jawai/parit-setia';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.03', `adm4_code` = '61.01.03.2006', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Pelimpaan,_Jawai,_Sambas', `name` = 'Pelimpaan' WHERE `slug` = 'jawai/pelimpaan';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.03', `adm4_code` = '61.01.03.2005', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Sarang_Burung_Kuala,_Jawai,_Sambas', `name` = 'Sarang Burung Kuala' WHERE `slug` = 'jawai/sarang-burung-kuala';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.03', `adm4_code` = '61.01.03.2004', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Sarang_Burung_Usrat,_Jawai,_Sambas', `name` = 'Sarang Burung Usrat' WHERE `slug` = 'jawai/sarang-burung-usrat';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.03', `adm4_code` = '61.01.03.2003', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Sarang_Burung_Kolam,_Jawai,_Sambas', `name` = 'Sarang Burung Kolam' WHERE `slug` = 'jawai/sarang-burung-kolam';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.03', `adm4_code` = '61.01.03.2002', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Sungai_Nilam,_Jawai,_Sambas', `name` = 'Sungai Nilam' WHERE `slug` = 'jawai/sungai-nilam';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.03', `adm4_code` = '61.01.03.2001', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Sarang_Burung_Danau,_Jawai,_Sambas', `name` = 'Sarang Burung Danau' WHERE `slug` = 'jawai/sarang-burung-danau';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.03', `adm4_code` = '61.01.03.2021', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Lambau,_Jawai,_Sambas', `name` = 'Lambau' WHERE `slug` = 'jawai/lambau';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.03', `adm4_code` = '61.01.03.2022', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Mutus_Darussalam,_Jawai,_Sambas', `name` = 'Mutus Darussalam' WHERE `slug` = 'jawai/mutus-darussalam';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.16', `adm4_code` = '61.01.16.2001', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Jawai_Laut,_Jawai_Selatan,_Sambas', `name` = 'Jawai Laut' WHERE `slug` = 'jawai-selatan/jawai-laut';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.16', `adm4_code` = '61.01.16.2002', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Jelu_Air,_Jawai_Selatan,_Sambas', `name` = 'Jelu Air' WHERE `slug` = 'jawai-selatan/jelu-air';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.16', `adm4_code` = '61.01.16.2006', `wikipedia_url` = NULL, `name` = 'Sarilaba B' WHERE `slug` = 'jawai-selatan/sarilaba-b';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.16', `adm4_code` = '61.01.16.2008', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Semperiuk_B,_Jawai_Selatan,_Sambas', `name` = 'Semperiuk B' WHERE `slug` = 'jawai-selatan/semperiuk-b';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.16', `adm4_code` = '61.01.16.2009', `wikipedia_url` = NULL, `name` = 'Sabaran' WHERE `slug` = 'jawai-selatan/sabaran';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.16', `adm4_code` = '61.01.16.2007', `wikipedia_url` = NULL, `name` = 'Semperiuk A' WHERE `slug` = 'jawai-selatan/semperiuk-a';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.16', `adm4_code` = '61.01.16.2005', `wikipedia_url` = NULL, `name` = 'Sarilaba A' WHERE `slug` = 'jawai-selatan/sarilaba-a';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.16', `adm4_code` = '61.01.16.2003', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Matang_Terap,_Jawai_Selatan,_Sambas', `name` = 'Matang Terap' WHERE `slug` = 'jawai-selatan/matang-terap';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.16', `adm4_code` = '61.01.16.2004', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Suah_Api,_Jawai_Selatan,_Sambas', `name` = 'Suah Api' WHERE `slug` = 'jawai-selatan/suah-api';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.02', `adm4_code` = '61.01.02.2010', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Teluk_Kaseh,_Teluk_Keramat,_Sambas', `name` = 'Teluk Kaseh' WHERE `slug` = 'teluk-keramat/teluk-kaseh';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.02', `adm4_code` = '61.01.02.2009', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Sengawang,_Teluk_Keramat,_Sambas', `name` = 'Sengawang' WHERE `slug` = 'teluk-keramat/sengawang';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.02', `adm4_code` = '61.01.02.2008', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Sungai_Baru,_Teluk_Keramat,_Sambas', `name` = 'Sungai Baru' WHERE `slug` = 'teluk-keramat/sungai-baru';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.02', `adm4_code` = '61.01.02.2007', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Berlimang,_Teluk_Keramat,_Sambas', `name` = 'Berlimang' WHERE `slug` = 'teluk-keramat/berlimang';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.02', `adm4_code` = '61.01.02.2006', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Puringan,_Teluk_Keramat,_Sambas', `name` = 'Puringan' WHERE `slug` = 'teluk-keramat/puringan';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.02', `adm4_code` = '61.01.02.2013', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Kubangga,_Teluk_Keramat,_Sambas', `name` = 'Kubangga' WHERE `slug` = 'teluk-keramat/kubangga';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.02', `adm4_code` = '61.01.02.2012', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Tambatan,_Teluk_Keramat,_Sambas', `name` = 'Tambatan' WHERE `slug` = 'teluk-keramat/tambatan';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.02', `adm4_code` = '61.01.02.2005', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Lela,_Teluk_Keramat,_Sambas', `name` = 'Lela' WHERE `slug` = 'teluk-keramat/lela';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.02', `adm4_code` = '61.01.02.2001', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Sungai_Kumpai,_Teluk_Keramat,_Sambas', `name` = 'Sungai Kumpai' WHERE `slug` = 'teluk-keramat/sungai-kumpai';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.02', `adm4_code` = '61.01.02.2002', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Sekura,_Teluk_Keramat,_Sambas', `name` = 'Sekura' WHERE `slug` = 'teluk-keramat/sekura';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.02', `adm4_code` = '61.01.02.2011', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Sepadu,_Teluk_Keramat,_Sambas', `name` = 'Sepadu' WHERE `slug` = 'teluk-keramat/sepadu';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.02', `adm4_code` = '61.01.02.2028', `wikipedia_url` = NULL, `name` = 'Tanjung Keracut' WHERE `slug` = 'teluk-keramat/tanjung-keracut';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.02', `adm4_code` = '61.01.02.2029', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Sebagu,_Teluk_Keramat,_Sambas', `name` = 'Sebagu' WHERE `slug` = 'teluk-keramat/sebagu';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.02', `adm4_code` = '61.01.02.2031', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Kuala_Pangkalan_Keramat,_Teluk_Keramat,_Sambas', `name` = 'Kuala Pangkalan Keramat' WHERE `slug` = 'teluk-keramat/kuala-pangkalan-keramat';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.02', `adm4_code` = '61.01.02.2030', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Mekar_Sekuntum,_Teluk_Keramat,_Sambas', `name` = 'Mekar Sekuntum' WHERE `slug` = 'teluk-keramat/mekar-sekuntum';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.02', `adm4_code` = '61.01.02.2026', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Teluk_Kembang,_Teluk_Keramat,_Sambas', `name` = 'Teluk Kembang' WHERE `slug` = 'teluk-keramat/teluk-kembang';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.02', `adm4_code` = '61.01.02.2020', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Sungai_Serabek,_Teluk_Keramat,_Sambas', `name` = 'Sungai Serabek' WHERE `slug` = 'teluk-keramat/sungai-serabek';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.02', `adm4_code` = '61.01.02.2004', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Pedada,_Teluk_Keramat,_Sambas', `name` = 'Pedada' WHERE `slug` = 'teluk-keramat/pedada';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.02', `adm4_code` = '61.01.02.2003', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Tri_Mandayan,_Teluk_Keramat,_Sambas', `name` = 'Tri Mandayan' WHERE `slug` = 'teluk-keramat/tri-mandayan';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.02', `adm4_code` = '61.01.02.2021', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Sayang_Sedayu,_Teluk_Keramat,_Sambas', `name` = 'Sayang Sedayu' WHERE `slug` = 'teluk-keramat/sayang-sedayu';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.02', `adm4_code` = '61.01.02.2027', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Samustida,_Teluk_Keramat,_Sambas', `name` = 'Samustida' WHERE `slug` = 'teluk-keramat/samustida';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.02', `adm4_code` = '61.01.02.2022', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Pipit_Teja,_Teluk_Keramat,_Sambas', `name` = 'Pipit Teja' WHERE `slug` = 'teluk-keramat/pipit-teja';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.02', `adm4_code` = '61.01.02.2025', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Mulia,_Teluk_Keramat,_Sambas', `name` = 'Mulia' WHERE `slug` = 'teluk-keramat/mulia';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.02', `adm4_code` = '61.01.02.2024', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Matang_Segantar,_Teluk_Keramat,_Sambas', `name` = 'Matang Segantar' WHERE `slug` = 'teluk-keramat/matang-segantar';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.02', `adm4_code` = '61.01.02.2032', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Sabing,_Teluk_Keramat,_Sambas', `name` = 'Sabing' WHERE `slug` = 'teluk-keramat/sabing';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.11', `adm4_code` = '61.01.11.2006', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Ratu_Sepudak,_Galing,_Sambas', `name` = 'Ratu Sepudak' WHERE `slug` = 'galing/ratu-sepudak';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.11', `adm4_code` = '61.01.11.2002', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Sungai_Palah,_Galing,_Sambas', `name` = 'Sungai Palah' WHERE `slug` = 'galing/sungai-palah';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.11', `adm4_code` = '61.01.11.2001', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Sagu,_Galing,_Sambas', `name` = 'Sagu' WHERE `slug` = 'galing/sagu';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.11', `adm4_code` = '61.01.11.2004', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Tempapan_Kuala,_Galing,_Sambas', `name` = 'Tempapan Kuala' WHERE `slug` = 'galing/tempapan-kuala';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.11', `adm4_code` = '61.01.11.2003', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Galing,_Galing,_Sambas', `name` = 'Galing' WHERE `slug` = 'galing/galing';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.11', `adm4_code` = '61.01.11.2005', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Tempapan_Hulu,_Galing,_Sambas', `name` = 'Tempapan Hulu' WHERE `slug` = 'galing/tempapan-hulu';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.11', `adm4_code` = '61.01.11.2007', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Tri_Kembang,_Galing,_Sambas', `name` = 'Tri Kembang' WHERE `slug` = 'galing/tri-kembang';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.11', `adm4_code` = '61.01.11.2008', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Tri_Gadu,_Galing,_Sambas', `name` = 'Tri Gadu' WHERE `slug` = 'galing/tri-gadu';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.11', `adm4_code` = '61.01.11.2010', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Sijang,_Galing,_Sambas', `name` = 'Sijang' WHERE `slug` = 'galing/sijang';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.11', `adm4_code` = '61.01.11.2009', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Teluk_Pandan,_Galing,_Sambas', `name` = 'Teluk Pandan' WHERE `slug` = 'galing/teluk-pandan';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.17', `adm4_code` = '61.01.17.2004', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Semata,_Tangaran,_Sambas', `name` = 'Semata' WHERE `slug` = 'tangaran/semata';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.17', `adm4_code` = '61.01.17.2001', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Tangaran,_Tangaran,_Sambas', `name` = 'Tangaran' WHERE `slug` = 'tangaran/tangaran';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.17', `adm4_code` = '61.01.17.2005', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Merpati,_Tangaran,_Sambas', `name` = 'Merpati' WHERE `slug` = 'tangaran/merpati';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.17', `adm4_code` = '61.01.17.2002', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Simpang_Empat,_Tangaran,_Sambas', `name` = 'Simpang Empat' WHERE `slug` = 'tangaran/simpang-empat';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.17', `adm4_code` = '61.01.17.2006', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Pancur,_Tangaran,_Sambas', `name` = 'Pancur' WHERE `slug` = 'tangaran/pancur';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.17', `adm4_code` = '61.01.17.2007', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Arung_Parak,_Tangaran,_Sambas', `name` = 'Arung Parak' WHERE `slug` = 'tangaran/arung-parak';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.17', `adm4_code` = '61.01.17.2003', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Merabuan,_Tangaran,_Sambas', `name` = 'Merabuan' WHERE `slug` = 'tangaran/merabuan';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.17', `adm4_code` = '61.01.17.2008', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Arung_Medang,_Tangaran,_Sambas', `name` = 'Arung Medang' WHERE `slug` = 'tangaran/arung-medang';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.06', `adm4_code` = '61.01.06.2012', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Sepantai,_Sejangkung,_Sambas', `name` = 'Sepantai' WHERE `slug` = 'sejangkung/sepantai';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.06', `adm4_code` = '61.01.06.2011', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Semanga,_Sejangkung,_Sambas', `name` = 'Semanga' WHERE `slug` = 'sejangkung/semanga';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.06', `adm4_code` = '61.01.06.2010', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Perigi_Limus,_Sejangkung,_Sambas', `name` = 'Perigi Limus' WHERE `slug` = 'sejangkung/perigi-limus';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.06', `adm4_code` = '61.01.06.2009', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Senujuh,_Sejangkung,_Sambas', `name` = 'Senujuh' WHERE `slug` = 'sejangkung/senujuh';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.06', `adm4_code` = '61.01.06.2008', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Sendoyan,_Sejangkung,_Sambas', `name` = 'Sendoyan' WHERE `slug` = 'sejangkung/sendoyan';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.06', `adm4_code` = '61.01.06.2007', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Perigi_Landu,_Sejangkung,_Sambas', `name` = 'Perigi Landu' WHERE `slug` = 'sejangkung/perigi-landu';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.06', `adm4_code` = '61.01.06.2005', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Parit_Raja,_Sejangkung,_Sambas', `name` = 'Parit Raja' WHERE `slug` = 'sejangkung/parit-raja';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.06', `adm4_code` = '61.01.06.2006', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Piantus,_Sejangkung,_Sambas', `name` = 'Piantus' WHERE `slug` = 'sejangkung/piantus';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.06', `adm4_code` = '61.01.06.2003', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Sekuduk,_Sejangkung,_Sambas', `name` = 'Sekuduk' WHERE `slug` = 'sejangkung/sekuduk';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.06', `adm4_code` = '61.01.06.2004', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Setalik,_Sejangkung,_Sambas', `name` = 'Setalik' WHERE `slug` = 'sejangkung/setalik';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.06', `adm4_code` = '61.01.06.2001', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Sulung,_Sejangkung,_Sambas', `name` = 'Sulung' WHERE `slug` = 'sejangkung/sulung';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.06', `adm4_code` = '61.01.06.2002', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Penakalan,_Sejangkung,_Sambas', `name` = 'Penakalan' WHERE `slug` = 'sejangkung/penakalan';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.09', `adm4_code` = '61.01.09.2002', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Sebunga,_Sajingan_Besar,_Sambas', `name` = 'Sebunga' WHERE `slug` = 'sajingan-besar/sebunga';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.09', `adm4_code` = '61.01.09.2001', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Kaliau,_Sajingan_Besar,_Sambas', `name` = 'Kaliau''' WHERE `slug` = 'sajingan-besar/kaliau';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.09', `adm4_code` = '61.01.09.2004', `wikipedia_url` = NULL, `name` = 'Sanatab' WHERE `slug` = 'sajingan-besar/sanatab';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.09', `adm4_code` = '61.01.09.2003', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Santaban,_Sajingan_Besar,_Sambas', `name` = 'Santaban' WHERE `slug` = 'sajingan-besar/santaban';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.09', `adm4_code` = '61.01.09.2005', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Sungai_Bening,_Sajingan_Besar,_Sambas', `name` = 'Sungai Bening' WHERE `slug` = 'sajingan-besar/sungai-bening';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.08', `adm4_code` = '61.01.08.2006', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Kalimantan,_Paloh,_Sambas', `name` = 'Kalimantan' WHERE `slug` = 'paloh/kalimantan';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.08', `adm4_code` = '61.01.08.2005', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Matang_Danau,_Paloh,_Sambas', `name` = 'Matang Danau' WHERE `slug` = 'paloh/matang-danau';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.08', `adm4_code` = '61.01.08.2004', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Tanah_Hitam,_Paloh,_Sambas', `name` = 'Tanah Hitam' WHERE `slug` = 'paloh/tanah-hitam';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.08', `adm4_code` = '61.01.08.2003', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Malek,_Paloh,_Sambas', `name` = 'Malek' WHERE `slug` = 'paloh/malek';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.08', `adm4_code` = '61.01.08.2002', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Nibung,_Paloh,_Sambas', `name` = 'Nibung' WHERE `slug` = 'paloh/nibung';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.08', `adm4_code` = '61.01.08.2001', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Sebubus,_Paloh,_Sambas', `name` = 'Sebubus' WHERE `slug` = 'paloh/sebubus';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.08', `adm4_code` = '61.01.08.2007', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Temajuk,_Paloh,_Sambas', `name` = 'Temajuk' WHERE `slug` = 'paloh/temajuk';
--> statement-breakpoint
UPDATE `regions` SET `adm1_code` = '61', `adm2_code` = '61.01', `adm3_code` = '61.01.08', `adm4_code` = '61.01.08.2008', `wikipedia_url` = 'https://id.wikipedia.org/wiki/Mentibar,_Paloh,_Sambas', `name` = 'Mentibar' WHERE `slug` = 'paloh/mentibar';
