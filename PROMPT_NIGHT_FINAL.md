# PROMPT_NIGHT_FINAL.md — "yö prompt final" (team spec, 29.11.2026 night)

Source: Google Doc "Prompt Hackathon – Atenos: muistiinpanot ja ideat", section "yö prompt final!" (copied verbatim below, Finnish).
**Precedence:** repository collaboration and safety rules in `AGENTS.md` > **this file** > every earlier PROMPT*.md.
How this spec is implemented, and what is left: `docs/recon-core/ARCHITECTURE.md`, `docs/recon-core/AUDIT.md`, `docs/recon-core/HANDOFF.md`.

---

# SYSTEM PROMPT — ReCon: Major Product Iteration

## 0. Kehityskierroksen luonne ja nykyisen toteutuksen arviointi

Tämä on merkittävä, tuotteen toimintalogiikkaa ja arkkitehtuuria uudistava kehityskierros, ei aikaisemman käyttöliittymän pieni jatkokehitys.

Älä oleta, että aikaisemmissa system prompteissa määritellyt käyttöliittymäratkaisut, pelimekaniikat, tietorakenteet tai backendin toteutustavat ovat edelleen optimaalisia.

Tämän promptin vaatimukset ovat ensisijaisia suhteessa aikaisempiin tuote- ja toteutusvaatimuksiin. Repositoryn yhteistyö- ja turvallisuusohjeet pysyvät kuitenkin voimassa.

### 0.1. Selvitä nykyisen demon ongelmat

Ennen kehitystyön aloittamista tutustu:

- Nykyiseen lähdekoodiin ja arkkitehtuuriin.
- Aikaisempiin system prompteihin.
- Git-historiaan ja viimeisimpiin iteraatioihin.
- Nykyisen demon toteutukseen.
- Projektin etenemisdokumentaatioon.

Selvitä, miksi nykyinen demo ei tällä hetkellä toimi tarkoitetulla tavalla.

Tarkastele sekä mahdollisia teknisiä ongelmia että perustavanlaatuisempia arkkitehtuuriin, käyttöliittymään ja simulaation toimintalogiikkaan liittyviä ongelmia.

Arvioi erityisesti, kannattaisiko kehityksen lähtökohdaksi ottaa esimerkiksi yksi aikaisempi iteraatio nykyisen version sijaan.

Älä automaattisesti rakenna uusimman toteutuksen päälle. Mikäli aikaisempi versio tarjoaa paremman lähtökohdan uudelle tuotevisiolle, hyödynnä sitä.

Säilytä nykyinen toteutus palautettavissa Gitin kautta.

Älä myöskään säilytä vanhoja komponentteja, ominaisuuksia tai abstraktioita pelkästään siksi, että niiden toteuttamiseen on aikaisemmin käytetty aikaa.

Tee perusteltu valinta kehityksen lähtökohdasta ja jatka sen perusteella toteutukseen.

---

# 1. Tavoite ja rajaukset

Rakenna selkeä, nopea ja minimalistinen **työpöytäsovellus** (älä tee mobiiliversiota tai responsiivisia mobiilinäkymiä) johtoryhmän strategisten päätösten simulointiin.

Lisää tähän demoversioon **vain ominaisuuksia, joiden konkreettinen hyöty päätöksenteolle on selkeästi perusteltavissa**.

Pidä toteutus suoraviivaisena ja keskity toimivaan ytimeen.

## 1.1. Tuotteen taustakonteksti

ReConia kehitetään Atenosin hackathon-haasteeseen strategisen päätöksenteon ja organisaation oppimisen työkaluksi.

Tuotteen tarkoituksena on auttaa yritysjohtoa ymmärtämään strategisten päätösten mahdollisia seurauksia, tunnistamaan piileviä riippuvuuksia sekä löytämään riskejä ja mahdollisuuksia, joita se ei välttämättä ole aikaisemmin riittävästi tarkastellut.

Keskeinen pitkän aikavälin ajatus on, että tekoälyn kyky generoida informaatiota ja vaihtoehtoisia tapahtumaketjuja ei itsessään ole arvokkain ominaisuus.

Arvo syntyy siitä, että ohjelma tunnistaa, mikä informaatio on juuri kyseiselle yritykselle ja sen johtoryhmälle merkityksellistä.

Tätä periaatetta tulee hyödyntää uuden tuotteen suunnittelussa ilman, että aikaisempien iteraatioiden käyttöliittymä tai pelimekaniikka rajoittaa uutta toteutusta.

Käyttäjää ei esimerkiksi tarvitse pakottaa valitsemaan vaihtoehtoisten maailmantilojen tai maailmankuvien välillä jokaisen strategisen päätöksen jälkeen.

Älä myöskään rakenna pakollista A/B-johtoryhmäprofiilien valintaa osaksi normaalia käyttökokemusta.

Tärkeintä on strategisten päätösten tutkiminen, niiden seurausten ymmärtäminen ja päätöksenteon tukeminen.

---

# 2. Backend-arkkitehtuuri ja päätöksenteon laajentaminen (Keskeiset muutokset)

## A. Strategiset päätökset eivät ole vain fyysisiä – merkittävä muutos backendiin

### Laajenna päätösavaruus pois pelkästä fyysisestä infrastruktuurista

Strategiset vaihtoehdot eivät saa rajoittua fyysisiin investointeihin tai sijaintipäätöksiin (kuten *logistiikkakeskuksen perustaminen*, *jakelukeskusten avaaminen* tai *toimitilojen hankinta*).

### Sisällytä aineettomat, organisatoriset ja ihmislähtöiset päätökset ytimeen

Backendin täytyy generoida ja käsitellä tasavertaisina strategisina valintoina esimerkiksi:

- **Henkilöstö- ja palkkauspäätökset (HR & rekrytointi):** esim. paikallisen maajohtajan ja myyntitiimin rekrytointi vs. nykyisen organisaation hajautettu malli, avainosaajien houkuttelu, tiimirakenteen muutos tai ulkoistetun työvoiman käyttö.
- **Kieli- ja kulttuurivalinnat:** esim. suomenkielisen asiakasrajapinnan, tuen ja dokumentaation rakentaminen vs. pelkällä englannilla operoiminen paikallisessa markkinassa.
- **Juridiset, hallinnolliset ja sopimustekniset valinnat:** esim. paikallisen tytäryhtiön perustaminen, työlainsäädännön ja työehtosopimusten (TES) reunaehdot, tietosuoja- ja viranomaisvaatimukset sekä kumppanisopimusten sitovuus.

### Vaikutus backendin logiikkaan

Tämä muutos vaikuttaa backendiin merkittävästi.

Päätöspuun haarautuminen (siirtymä päätöksestä A päätökseen B), todennäköisyyksien laskenta, sidosryhmämallinnus sekä Uhat- ja Data-tuotokset eivät voi perustua pelkkään kapasiteetti- tai kustannuslaskentaan.

Aineettomien strategisten päätösten täytyy aidosti vaikuttaa simulaation toimintalogiikkaan, myöhempiin päätösvaihtoehtoihin, sidosryhmien käyttäytymiseen ja strategisiin seurauksiin.

Älä toteuta tätä muutosta pelkästään lisäämällä uusia tekstimuotoisia päätösvaihtoehtoja vanhan simulaatiomoottorin päälle.

Esimerkiksi paikallisen maajohtajan palkkaaminen ei ole pelkästään henkilöstökustannus. Se voi vaikuttaa paikalliseen markkinaymmärrykseen, päätöksenteon nopeuteen, organisaation sisäiseen vallanjakoon, rekrytointikykyyn sekä suhteisiin emoyhtiön johdon kanssa.

Vastaavasti kielivalinta ei ole pelkästään käännöskustannus, vaan sillä voi olla vaikutuksia asiakaskokemukseen, luottamukseen, henkilöstön toimintaan ja markkinoille pääsyyn.

Juridiset vaatimukset voivat puolestaan rajoittaa päätösten toteuttamiskelpoisuutta eivätkä ole aina pelkkiä kustannuksia tai satunnaisia riskejä.

Todennäköisyyksien laskennassa ja arvioinnissa tulee huomioida nämä moniulotteiset vaikutukset. Erottele mallin oletuksiin perustuvat arviot empiirisesti perustelluista todennäköisyyksistä.

---

## B. Yrityksen sisäiset jännitteet strategisten päätösten seurauksena

Yritys ei ole yksi yhtenäinen toimija, jonka kaikki osat toteuttavat automaattisesti johdon päätöksiä samalla tavalla.

Yrityksen sisäisillä toimijoilla voi olla erilaisia tavoitteita, kannustimia, näkemyksiä, vastuualueita ja resursseja.

Huomioi strategisten päätösten seurauksissa esimerkiksi:

- Osastojen väliset ristiriidat.
- Henkilökohtaiset ja osastokohtaiset kannustinjärjestelmät.
- Palkitsemisjärjestelmät.
- Sisäiset valtasuhteet ja päätösvalta.
- Muutosvastarinta.
- Yrityskulttuuri.
- Henkilöstön motivaatio.
- Resurssien ja johdon huomion jakautuminen.
- Eri liiketoimintayksiköiden keskenään ristiriitaiset tavoitteet.

Strateginen päätös voi synnyttää yrityksen sisälle uusia jännitteitä, voimistaa olemassa olevia ristiriitoja tai ratkaista niitä.

Esimerkiksi paikallisen maajohtajan rekrytointi voi parantaa Suomen liiketoiminnan toimintakykyä, mutta samalla aiheuttaa epäselvyyttä nykyisen pohjoismaisen johdon vastuualueissa ja päätösvallassa.

Aggressiivinen kasvustrategia voi puolestaan olla ristiriidassa CFO:n kannattavuustavoitteiden kanssa.

Myyntivolyymiin sidottu bonusjärjestelmä voi kannustaa toimintaan, joka heikentää yrityksen kokonaiskannattavuutta.

Tällaiset ristiriidat voivat olla strategisen päätöksenteon kannalta yhtä merkittäviä tai merkittävämpiä kuin ulkoisten kilpailijoiden vastatoimet.

Sisäisiä jännitteitä ei kuitenkaan tule generoida väkisin. Niiden pitää perustua yrityksen tilanteeseen, toimijoiden intresseihin ja tutkittavan päätöksen seurauksiin.

Kannustimien tulee vaikuttaa toimijoiden käyttäytymiseen, ei pelkästään käyttäytymisestä tuotettuihin sanallisiin perusteluihin.

---

## C. Agenttipohjaisen mallinnuksen taustaperiaatteet

Aikaisemmissa iteraatioissa olemme suunnitelleet backendin hyödyntävän erilaisia agentteja ja laskennallisia malleja yrityksen toimintaympäristön ymmärtämiseksi.

Tätä ajatusta kannattaa hyödyntää uudessa arkkitehtuurissa silloin, kun se tuottaa konkreettista lisäarvoa.

Kaikkia sidosryhmiä ei tarvitse mallintaa samalla tarkkuudella.

Strategisesti merkittäviä ja itsenäistä päätösvaltaa käyttäviä toimijoita voidaan mallintaa yksittäisinä agentteina.

Tällaisia voivat olla esimerkiksi:

- Merkittävät kilpailijat.
- Avainasiakkaat.
- Kriittiset kumppanit.
- Yrityksen sisäiset johtajat.
- Maajohtajat.
- Keskeiset osastot.

Samankaltaisia toimijoita voidaan mallintaa ryhminä, mikäli yksittäisten toimijoiden erottaminen ei tuo merkittävää lisäarvoa.

Yleistä kuluttajakysyntää, kausivaihtelua ja muita aggregoituja ilmiöitä voidaan puolestaan käsitellä laskennallisilla tai yksinkertaistetuilla käyttäytymismalleilla.

Mallinnustarkkuuden tulee riippua tutkittavasta strategisesta kysymyksestä.

Aikaisemmassa arkkitehtuurissa on erotettu kolme toiminnallista roolia:

1. Sidosryhmäagentit, jotka mallintavat toimijoiden käyttäytymistä.
2. Game Director, joka koordinoi reaktioita ja niiden välisiä syy-seuraussuhteita.
3. AI Analyst, joka arvioi havaintojen strategista merkitystä yritysjohdolle.

Hyödynnä tätä työnjakoa, mikäli se soveltuu uuteen toteutukseen.

Älä kuitenkaan anna aikaisemman agenttiarkkitehtuurin tai sen teknisten rajapintojen estää perustavanlaatuisia muutoksia, mikäli uusi toimintalogiikka niitä edellyttää.

---

# 3. Yrityksen aikaisemman tiedon hyödyntäminen

ReConin pidemmän aikavälin tuotevisiossa oletamme, että yrityksestä on jo kertynyt merkittävä määrä tietoa esimerkiksi laajemman johtamisjärjestelmän kautta.

Tämä tieto voi sisältää:

- Johtoryhmän ja hallituksen kokousmuistioita.
- Aikaisempia strategisia päätöksiä.
- Päätösten perusteluja.
- Johdon oletuksia.
- Yrityksen strategisia tavoitteita.
- Organisaatiorakenteita.
- Kannustinjärjestelmiä.
- Yrityskulttuuria.
- Sisäisiä erimielisyyksiä.
- Markkina- ja kilpailijatietoja.
- Taloudellista ja operatiivista dataa.

Tarkoituksena on hyödyntää tätä tietoa sekä yrityksen toiminnan mallintamisessa että strategisesti merkityksellisten havaintojen tunnistamisessa.

Esimerkiksi johtoryhmän aikaisemmista kokousmuistioista voidaan tunnistaa, että kilpailijoiden hinnoittelureaktioita on käsitelty jo kattavasti, mutta paikallisen organisaation rakentamiseen liittyviä ongelmia huomattavasti vähemmän.

Tämä voi vaikuttaa siihen, millaisia uhkia, seurauksia, epävarmuuksia ja tutkimisen arvoisia kysymyksiä ohjelma nostaa käyttäjän huomioon.

Aikaisemmassa tuotevisiossa olemme erottaneet toisistaan:

- Yrityksen ja sen toimintaympäristön todellisen tai hypoteettisen tilan (World State).
- Johdon aikaisempaan informaatioon perustuvan käsityksen siitä (Leadership Belief State).

Tämä erottelu on hyödyllinen strategisen oppimisen kannalta, mutta sen ei tarvitse näkyä käyttöliittymässä erillisenä ominaisuutena tai käyttäjän tekemänä valintana.

Kokoushistorian hyödyntämisen tulee tapahtua mahdollisimman luontevasti osana backendin analyysia.

Dokumentaation puuttuminen ei automaattisesti tarkoita sitä, ettei johto tiedä kyseisestä asiasta.

Demossa voidaan käyttää olemassa olevaa synteettistä organisaatiodataa. Kuvitteellinen sisäinen yritysdata tulee erottaa todellisesta yritysdatasta.

---

# 4. Päätöspuun ja käyttöliittymän toimintalogiikka

Aikaisemmissa iteraatioissa päätöspuu muodostui yritysjohdon tekemistä päätöksistä ja niiden seurauksena syntyvistä vaihtoehtoisista maailmantiloista.

Uudessa iteraatiossa älä oleta, että tämä on automaattisesti oikea tai ainoa käyttökelpoinen toimintamalli.

Erityisesti älä pakota käyttäjää valitsemaan kolmen vaihtoehtoisen tulevaisuuden välillä jokaisen strategisen päätöksen jälkeen.

Päätöspuun ensisijainen tarkoitus on auttaa käyttäjää tutkimaan strategisten päätösten välisiä suhteita, seurauksia ja vaihtoehtoja.

Käyttäjän pitäisi pystyä tarkastelemaan aikaisempia päätöksiä, muuttamaan niitä ja tutkimaan vaihtoehtoisia strategisia etenemistapoja ilman tarpeetonta käyttöliittymämonimutkaisuutta.

Säilytä mahdollisuus tutkia vaihtoehtoisia päätöksiä samasta lähtötilanteesta, mutta älä rakenna tämän ympärille tarpeettomia pakollisia pelivaiheita.

Aikaisemmin generoituja vaihtoehtoja voidaan hyödyntää backendissa riskien, epävarmuuksien ja päätösten mahdollisten seurausten arvioinnissa ilman, että kaikki vaihtoehdot täytyy esittää käyttäjälle erillisinä valittavina maailmoina.

Käyttöliittymän ja backendin työnjaon tulee perustua siihen, mikä auttaa johtoryhmää tekemään parempia päätöksiä.

---

# 5. Toteutuksen periaatteet

Tämä kehityskierros voi edellyttää merkittäviä muutoksia sekä frontendiin että backendiin.

Älä rajoita toteutusta pelkästään aikaisemman käyttöliittymän yksinkertaistamiseen.

Älä myöskään oleta, että olemassa olevat päätöskategoriat, agentit, simulaatiosäännöt tai Analystin valmiiksi määritellyt teemat kattavat uuden tuotteen tarpeet.

Arvioi, mitä kannattaa säilyttää, mitä kannattaa muuttaa ja mitä kannattaa poistaa.

Pidä demoversio mahdollisimman kevyenä ja vältä tarpeetonta API-krediittien käyttöä. Älä kuitenkaan anna nykyisen mock-toteutuksen rakenteen määrätä uuden tuotteen toimintalogiikkaa.

Varmista erityisesti, että uudet aineettomat, organisatoriset ja ihmislähtöiset päätökset vaikuttavat aidosti backendin toimintaan eivätkä jää pelkiksi käyttöliittymään lisätyiksi vaihtoehdoiksi.

Testaa uudistetun demon keskeinen päätöksentekoprosessi kokonaisuutena.

Dokumentoi:

- Nykyisestä demosta tunnistetut ongelmat.
- Valittu kehityksen lähtökohta.
- Keskeiset arkkitehtuurimuutokset.
- Toimivat ominaisuudet.
- Tunnetut rajoitteet.
- Mahdolliset keskeneräiset ominaisuudet.

Tavoitteena on rakentaa toimiva, minimalistinen strategisen päätöksenteon tuote, joka kykenee käsittelemään yrityksen toimintaa moniulotteisesti.

**Aikaisemmat iteraatiot tarjoavat hyödyllistä kontekstia, mutta ne eivät määrittele uuden tuotteen lopullista muotoa.**
