-- Quiz de démonstration (15 questions)
with quiz as (
  insert into public.quizzes (title, description) values ('Culture générale – démo', '15 questions pour tester Fouquiz : QCM, vrai/faux, réponses libres et image.') returning id
)
insert into public.questions (quiz_id, position, kind, text, image_url, choices, correct, accepted, time_limit, explanation)
select quiz.id, v.p, v.k, v.t, v.i, v.ch::jsonb, v.co::int, v.ac::jsonb, v.tl, v.e
from quiz, (values
(0,'qcm','Quelle est la capitale de l''Australie ?','','["Sydney", "Canberra", "Melbourne", "Perth"]',1,'[]',15,'Canberra a été créée de toutes pièces pour être capitale, en compromis entre Sydney et Melbourne.'),
(1,'vf','La Grande Muraille de Chine est visible à l''œil nu depuis la Lune.','','["Vrai", "Faux"]',1,'[]',10,'C''est un mythe : elle est bien trop étroite pour être distinguée à cette distance.'),
(2,'qcm','De quel pays est ce drapeau ?','/drapeau-italie.svg','["Irlande", "Italie", "Hongrie", "Mexique"]',1,'[]',15,'Trois bandes verticales vert, blanc, rouge : c''est le drapeau italien.'),
(3,'libre','Quel est le plus grand océan du monde ?','','[]',null,'["Pacifique", "Océan Pacifique", "L''océan Pacifique"]',20,'L''océan Pacifique couvre environ un tiers de la surface du globe.'),
(4,'qcm','Combien de joueurs une équipe de football aligne-t-elle sur le terrain, gardien compris ?','','["9", "10", "11", "12"]',2,'[]',10,'Onze joueurs : dix joueurs de champ et un gardien.'),
(5,'qcm','Qui a peint la Joconde ?','','["Michel-Ange", "Léonard de Vinci", "Raphaël", "Botticelli"]',1,'[]',15,'Léonard de Vinci l''a peinte au début du XVIe siècle ; elle est exposée au Louvre.'),
(6,'vf','Un kilo de plumes pèse plus lourd qu''un kilo de plomb.','','["Vrai", "Faux"]',1,'[]',10,'Les deux pèsent exactement un kilo : seul le volume change.'),
(7,'qcm','Quel est le symbole chimique de l''or ?','','["Ag", "Au", "Or", "Fe"]',1,'[]',15,'Au vient du latin « aurum ».'),
(8,'qcm','En quelle année le mur de Berlin est-il tombé ?','','["1985", "1989", "1991", "1979"]',1,'[]',20,'Le 9 novembre 1989.'),
(9,'libre','Quelle planète est surnommée « la planète rouge » ?','','[]',null,'["Mars"]',15,'Sa couleur vient de l''oxyde de fer présent à sa surface.'),
(10,'qcm','Quel est le plus grand mammifère terrestre ?','','["Éléphant d''Afrique", "Girafe", "Rhinocéros blanc", "Hippopotame"]',0,'[]',20,'L''éléphant de savane d''Afrique peut dépasser 6 tonnes.'),
(11,'vf','Botaniquement, la tomate est un fruit.','','["Vrai", "Faux"]',0,'[]',10,'Elle se développe à partir de la fleur et contient les graines : c''est bien un fruit.'),
(12,'qcm','Dans quelle ville se trouve la célèbre tour penchée ?','','["Florence", "Pise", "Venise", "Rome"]',1,'[]',15,'La tour de Pise penche depuis la fin de sa construction, à cause d''un sol meuble.'),
(13,'qcm','Combien de côtés a un hexagone ?','','["5", "6", "7", "8"]',1,'[]',10,'« Hexa » signifie six en grec.'),
(14,'libre','Quel fleuve traverse Paris ?','','[]',null,'["La Seine", "Seine"]',15,'La Seine, longue de 777 km, se jette dans la Manche.')
) as v(p,k,t,i,ch,co,ac,tl,e);
