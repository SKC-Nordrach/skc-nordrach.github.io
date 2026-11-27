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
