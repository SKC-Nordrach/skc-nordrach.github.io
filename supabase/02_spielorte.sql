-- Spielorte mit km und Fahrtzeit (einfache Strecke ab Hansjakob-Halle Nordrach)
-- Quelle: TomTom-Routing (schnellste Route, Auto, Samstag 12:00), Adressen laut Kegelbahnen-Liste
insert into public.spielorte (name, adresse, km_einfach, minuten_einfach, heim) values
('Hans-Jakob Kegelstüble Nordrach','Im Dorf 29, 77787 Nordrach',0,0,true),
('Ninepin Kegelcenter Lahr','Mauerweg 1, 77933 Lahr',25.4,35,false),
('Kegelcenter Önsbach','Gewerbestraße 39, 77855 Achern-Önsbach',58.8,43,false),
('Gasthaus zur Säge Wehr-Öflingen','Oberdorfstraße 5, 79664 Wehr-Öflingen',173.6,114,false),
('Herrengarten Wolfach','Kinzigstraße 10, 77709 Wolfach',27.9,34,false),
('Grüner Hof Zell a.H.','Grün 9, 77736 Zell am Harmersbach',10.1,14,false),
('Keglerschenke Menkens','Brücklesbünd 3, 77654 Offenburg-Rammersweier',30.6,31,false),
('Schützenhaus Offenburg','Im Stockfeld 11, 77656 Offenburg',28.8,26,false),
('Edwin Bühler Halle Goldscheuer','Kittersburger Str. 23, 77694 Kehl-Goldscheuer',38.7,35,false),
('ESV-Sportheim Freiburg','Kufsteiner Str. 2, 79115 Freiburg',66.2,70,false),
('Kegelsporthalle Freiburg','Ensisheimer Str. 7, 79110 Freiburg',60.4,63,false),
('Kegelstüble Winzeln','Zollhausstraße 33, 78737 Fluorn-Winzeln',50.4,54,false),
('Kegelstüble Bonndorf','Schwimmbadstraße 10, 79848 Bonndorf im Schwarzwald',104.1,104,false),
('Gaststätte Hauser Hattingen','Haubergstraße 3, 78194 Immendingen-Hattingen',102.5,93,false),
('SAVE am Schloßberg Unterkirnach','Sportlertreff 1, 78089 Unterkirnach',58.8,67,false),
('Untere Mühle Alpirsbach','Untere Mühle 2, 72275 Alpirsbach-Ehlenbogen',51.6,57,false),
('Stadthaus Neuenburg','Marktplatz 2, 79395 Neuenburg am Rhein',118.6,78,false);

-- Alle weiteren Kegelbahnen des Verbands (Kegelbahnen-Liste, Stand Nov. 2026)
-- km/Fahrtzeit: TomTom-Routing ab Nordrach, historischer Verkehr. Ungefähre Lage (Adresse unvollständig): ESV-Flügelrad Nürnberg, ESV-Sportheim Pirmasens, FV Burgberg, Kegelbahn Bobingen, Kegelbahn Schrezheim, Kegelbahn SV Pöllwitz, KV Heidelberg, Sportgaststätte Warmensteinach, SV BW Auma, SV 1926 Weidenstetten
insert into public.spielorte(name,adresse,km_einfach,minuten_einfach,telefon) values
('Alfred – Kunze – Sportpark Leipzig','Am Sportpark 2, 04179 Leipzig',608.1,314,'01772729902'),
('ASV Fronberg','Olympiastr. 2, 92421 Schwandorf',420.8,219,''),
('BC Schretzheim','Hubertusstraße 2, 89407 Dillingen an der Donau',302.2,170,'090713990'),
('Biedensandhalle Lampertheim','Weidweg 6, 68623 Lampertheim',185.4,113,'0620654138'),
('Bodenseesporthalle FN','Katharinenstr. 28, 88045 Friedrichshafen',176.5,143,'0754126241'),
('Cafe Seeblick Königsbronn','Uferstr. 3-5, 89564 Königsbronn-Itzelberg',257.9,177,'073286327'),
('Chambtalkeglerheim','Am Sportplatz 2, 93486 Runding',477.3,254,''),
('DJK Vereinsheim Ingolstadt','Lindberghstr. 73, 85051 Ingolstadt',385.3,230,'08418816100'),
('ESC Ulm','Einsteinstr. 48, 89077 Ulm',254.1,163,'07313799628'),
('ESV-Flügelrad Nürnberg','Finkenbrunn 145, 90469 Nürnberg',346.6,188,''),
('ESV-Kegelhalle Elsterwerda','Frauenhorststraße 3, 04910 Elsterwerda',704.6,371,'01778676481'),
('ESV-Kegelheim Villingen','Güterbahnhofstr. 15b, 78048 Villingen-Schwenningen',63.0,73,'0772123124'),
('ESV-Sportgaststätte Aulendorf','Poststr. 6, 88326 Aulendorf',173.5,161,'075258257'),
('ESV-Sportheim Pirmasens','Am Hauptbahnhof, 66953 Pirmasens',182.9,117,'0633166156'),
('ESV-Sportheim Rottweil','Untere Lehrstr. 8, 78628 Rottweil',72.1,71,'07419410763'),
('ESV-Sportheim Singen','Steißlinger Str. 57, 78224 Singen',130.0,98,'0773123166'),
('ESV-Sportlerklause Weil am Rhein','Dr. Peter-Willmann-Allee 8, 79576 Weil am Rhein',125.2,106,'0762172886'),
('Faule Magd Überlingen','Rauensteinstr. 16a, 88662 Überlingen',147.5,116,'07551936400'),
('FC Seeshaupt','Bahnhofstr. 12, 82402 Seeshaupt',426.0,266,''),
('Funk-Arena Ettlingen','Huttenkreuzstraße 1, 76275 Ettlingen',100.8,60,'072433588386'),
('FV Burgberg','Stettbergstraße 91, 89537 Giengen-Burgberg',282.1,157,''),
('Gasthaus Kreuz Biberach','Hauptstr. 26, 77781 Biberach',9.8,13,'07835549250'),
('Gasthaus Sonnenhof','Waldblick 11, 88416 Ochsenhausen',186.4,183,'07352663'),
('Halle Neun Nußloch','Kurpfalzstr. 75, 69226 Nußloch',151.4,99,''),
('Hans-Weber-Halle Rheinau','Im Hölzle 2, 77866 Rheinau',51.9,49,'07853742'),
('Hardthalle Neulußheim','Kornstr. 63, 68809 Neulußheim',144.1,94,'0620531755'),
('Hardtwaldhalle Sandhausen','Jahnstraße 3, 69207 Sandhausen',146.4,87,'062242999'),
('Hofwiesenzentrum Heilbronn','Hofwiesenstr. 40, 74081 Heilbronn',193.3,109,'015202098128'),
('KC Schwabsberg','Bahnhofweg 34, 73492 Rainau',262.1,163,'0796153303'),
('Kegelbahn Bamberg','Armeestr. 45, 96050 Bamberg',381.0,200,'095191768777'),
('Kegelbahn Bobingen','Am Stadtwald 10, 86399 Bobingen',340.5,186,'08234905832'),
('Kegelbahn Erlangen','Tennenloher Str. 68, 91058 Erlangen',376.6,203,'09131768438'),
('Kegelbahn Kipfenberg','Bachgasse 28, 85110 Kipfenberg',392.4,209,'084653266'),
('Kegelbahn Schongau','Diessener Str. 25, 86956 Schongau',390.3,218,'088617139337'),
('Kegelbahn Schrezheim','73479 Ellwangen-Schrezheim',301.4,173,''),
('Kegelbahn Suboptimal Achern','Morezstr. 4, 77855 Achern',57.0,46,'07841209096'),
('Kegelbahn SV Pöllwitz','07937 Zeulenroda-Triebes OT Pöllwitz',522.4,284,''),
('Kegelcenter Lorsch','Sachsenbuckelstr. 1, 64653 Lorsch',186.2,105,'062519895820'),
('Kegelstube Klengen','Siedlerstr. 3, 78086 Brigachtal',68.2,78,'0772124513'),
('Kegeltreff am Kloster Ellwangen','Klosterweg 36, 73479 Ellwangen',303.8,177,'07961625847'),
('Kegelzentrum Lonsee','Mühlweg 4, 89173 Lonsee',243.1,157,'07336345115'),
('Keglerheim Spaichingen','Gutenbergstraße 31, 78549 Spaichingen',84.3,80,'01627174025'),
('Keglerklause Mörfelden','Daimlerstr. 3, 64546 Mörfelden-Walldorf',224.2,122,'0610521921'),
('Keglerklause Zwickau','Marienthalerstr. 120, 08060 Zwickau',542.9,285,''),
('Keglertreff Dettenheim','Reutackerweg 10, 76706 Dettenheim',124.7,86,'07247944644'),
('Keglertreff Waldkirch','Mauermattenstr. 12c, 79183 Waldkirch',47.0,56,'076813990'),
('KSC Hattenburg','Waldblick 11, 88416 Ochsenhausen',202.1,179,'07352663'),
('Kurhaus Bad Rippoldsau','Kurhausstr. 2, 77776 Bad Rippoldsau-Schapbach',38.0,47,''),
('KV Heidelberg','Gottlieb-Daimler-Str., 69115 Heidelberg',154.0,88,'0622125080'),
('L''Incontro Betzigau','Am Sportpark 1, 87488 Betzigau',350.5,190,'083153078881'),
('Linde Oberbränd','Oberbränder Str. 16, 79871 Eisenbach-Oberbränd',74.4,84,'07657395'),
('Mägdeberg Mühlhausen','von-Rost-Str. 34, 78259 Mühlhausen-Ehingen',122.9,101,'077338129'),
('Mehrzweckhalle Plankstadt','Jahnstraße 25, 68723 Plankstadt',156.0,99,'06202924203'),
('MKV München','Säbener Str. 49, 81547 München',389.9,213,'0896958547'),
('Moldenberg Heidenheim/Brenz','Moldenberg 3, 89520 Heidenheim/Brenz',294.0,161,'073217545992'),
('MSV Sportpark Bautzen','Neusalzaer Str. 57, 02625 Bautzen',706.5,386,''),
('Reichmanns Kegelstube Hölzlebruck','Kupferhammer 5, 79822 Titisee-Neustadt',75.6,82,'076511422'),
('Rupertsberg Kleine Teepause','Ludwig-Weisser-Straße 42, 78112 St. Georgen',49.3,53,'015115201899'),
('SC Luhe-Wildenau','Sportplatzstraße 40, 92706 Luhe-Wildenau',437.9,223,'09607911159'),
('SC Sportheim Regensburg','Alfons-Auer-Str. 26, 93053 Regensburg',438.4,234,'0941702575'),
('Schwarzwälder Hof Hausach','Hegerfeldstr. 4, 77756 Hausach',22.0,23,'078316545'),
('SKC Töging','Ludwig-der-Bayer-Straße 25, 84513 Töging am Inn',464.4,243,'083613517565'),
('SKC 67 Eggolsheim','Hauptstr. 33, 91330 Eggolsheim',377.3,203,''),
('SKK Oberlauterbach','Schlossallee 6, 84076 Oberlauterbach',426.3,230,'08782941284'),
('SKV Rot Weiß Zerbst','Am Schützenplatz 1, 39261 Zerbst',679.6,369,''),
('Sommerau Tuttlingen','Stockacherstr. 161/1, 78259 Tuttlingen',101.7,91,'074613769'),
('Sonne Schwanau-Ottenheim','Kirchstr. 6, 77963 Schwanau',50.5,39,'078242040'),
('Sportanlage VfB Hallbergmoos','Am Söldnermoos 61, 85399 Hallbergmoos',401.2,209,'081199679782'),
('Sportcenter Hemsbach','Hütenfelder Str. 44, 69502 Hemsbach',175.3,104,''),
('Sportgaststätte Waikiki','An den Sportanlagen 1, 02699 Königswartha',707.5,381,'01785396017'),
('Sportgaststätte Warmensteinach','95485 Warmensteinach',441.8,230,''),
('Sporthotel Öhringen','An der Lehmgrube 17, 74613 Öhringen',211.2,122,'07941943310'),
('Sportpark Friesenstadion Sangerhausen','Kyffhäuserstr. 14, 06526 Sangerhausen',561.8,305,'03464573172'),
('Sportzentrum Mücheln','Eptinger Rain 66, 06249 Mücheln',599.8,315,'03463222850'),
('Sportzentrum Neumarkt','Deiningerweg 78, 92318 Neumarkt',376.2,219,'091814069030'),
('Sportzentrum Poing','Plieningerstr. 24, 85586 Poing',400.8,245,'08121973492'),
('Sportzentrum Zeulenroda-Triebes','Friedrich-Engelsstr. 10, 07937 Zeulenroda-Triebes',516.9,271,'036628809963'),
('Sternenberghalle Friesenheim','Friesenheimer Hauptstr. 71/73, 77948 Friesenheim',37.7,37,'078219821414'),
('SV BW Auma','Gerasche Str., 07955 Auma',530.3,289,'03662620071'),
('SV Wernburg','Bodelwitzer Str. 25, 07381 Wernburg',516.0,289,'015222768933'),
('SV 1926 Weidenstetten','Am Jungfernbühl, 89197 Weidenstetten',248.1,143,'07340565'),
('Tonis Tenne Eschbach','Rotlaubstr. 1, 79427 Eschbach',82.9,74,'076341381'),
('TSG Sportheim Buchenloch','Hermann-Lön-Str. 25, 67663 Kaiserslautern',190.3,132,'06314147214'),
('TSV Breitengüßbach','Im Sportplatz 18, 96149 Breitengüßbach',389.8,208,'09544950433'),
('TSV Denkendorf','Mühlhaldenstr. 111, 73770 Denkendorf',182.7,104,''),
('TSV Schott Mainz','Karlsbader Str. 23, 55122 Mainz',250.7,138,'06131687311'),
('TSV Vereinsheim','Moldenberg 3, 89520 Heidenheim-Schnaitheim',294.0,163,'0732122219'),
('TSV Vereinsheim Niederstotzingen','Jahnstr. 2, 89168 Niederstotzingen',274.4,168,'073259224433'),
('VFL Gaststätte im Kohlhau','Christian-Belser-Str. 63, 70597 Stuttgart',170.1,111,'071167416639'),
('VfL Hockenheim','Waldstr. 5, 68766 Hockenheim',149.4,86,'062053057205')
on conflict (name) do nothing;
-- Telefonnummern der bisherigen Spielorte
update public.spielorte set telefon='078549899368' where name='Edwin Bühler Halle Goldscheuer';
update public.spielorte set telefon='0761492110' where name='ESV-Sportheim Freiburg';
update public.spielorte set telefon='077618657' where name='Gasthaus zur Säge Wehr-Öflingen';
update public.spielorte set telefon='074626268' where name='Gaststätte Hauser Hattingen';
update public.spielorte set telefon='078356330' where name='Grüner Hof Zell a.H.';
update public.spielorte set telefon='07838511' where name='Hans-Jakob Kegelstüble Nordrach';
update public.spielorte set telefon='078341703' where name='Herrengarten Wolfach';
update public.spielorte set telefon='0784122299' where name='Kegelcenter Önsbach';
update public.spielorte set telefon='076183975' where name='Kegelsporthalle Freiburg';
update public.spielorte set telefon='077036659600' where name='Kegelstüble Bonndorf';
update public.spielorte set telefon='074027788' where name='Kegelstüble Winzeln';
update public.spielorte set telefon='07819481511' where name='Keglerschenke Menkens';
update public.spielorte set telefon='07821955343' where name='Ninepin Kegelcenter Lahr';
update public.spielorte set telefon='077219166228' where name='SAVE am Schloßberg Unterkirnach';
update public.spielorte set telefon='078163099941' where name='Schützenhaus Offenburg';
update public.spielorte set telefon='076319388840' where name='Stadthaus Neuenburg';
update public.spielorte set telefon='07444956606' where name='Untere Mühle Alpirsbach';
