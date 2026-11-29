> Source: Google Doc "Prompt Hackathon – Atenos: muistiinpanot ja ideat", section "uusi käyttöliittymä" (newest UI prompt), copied verbatim 29.11.2026.
> Agents: build the demo UI according to this spec. Engine and scenario stay in `src/recon/engine` and `src/recon/scenarios` (see `HANDOFF.md`).

# Tehtävä: Rakenna animoitu strategiasimulaattorin työpöytä-UI elokuvallisilla 3D-siirtymillä ja 3-jakoisella backendillä

## 1. Tavoite ja rajaukset

Rakenna erittäin dynaaminen, dynaamisesti animoitu ja minimalistinen **työpöytäsovellus** (älä tee mobiiliversiota tai responsiivisia mobiilinäkymiä) johtoryhmän strategisten päätösten simulointiin.

- **Käyttökokemuksen elävyys:** Käyttöliittymän on oltava jatkuvasti "elävä" ja jokaisen sivuvaihdon, klikkauksen ja näkymämuutoksen on tapahduttava äärimmäisen sulavasti (smooth), ilman töksähtäviä tai välittömiä (instant) tilanmuutoksia. Käytä dynaamisia häivytyksiä, fysiikkapohjaisia kamera-ajoja ja hiukkasparvien liikeanimaatioita.

- **Väriteema:** Syvä musta tausta (`#000000`), valkoiset hiukkaspilvet ja typografia (`#FFFFFF`) sekä hillityt oranssit korostuselementit (`#FF6B00`) aktiivisille valinnoille, tarkennuksille ja kriittisille riskitageille.

- **Symmetrinen kolmijakorakenne:** Ruutu jakautuu vasempaan `Threats`-osioon, keskimmäiseen päätösalueeseen ja oikeaan `AI analysis` -osioon ilman päällekkäisiä tai irrallisia laatikoita.

---

## 2. Dynamic transition ja sivujen dynaaminen latautuminen (UUSI PAINOTUS)

Kun käyttäjä klikkaa valintaa tai tekee päätöksen, uusi sivu/tila ei saa latautua staattisesti. Toteuta elokuvalliset ja fysiikkaan perustuvat siirtymäanimaatiot (Transitions):

- **Päätöksentekosiirtymä (Dynamic Phase Transition):** Kun käyttäjä klikkaa ja vahvistaa karusellista päätöksen (esim. *"Hire Finnish country manager"*):

  1. Valittu 3D-karusellipilvi "irtoaa" kehältään ja lentää/laajenee sulavasti ylöspäin (camera zoom / particle flight) asettuen uudeksi Top-Center -otsikkopilveksi.

  2. Vanha yläotsikkopilvi ja sen sivuilla olleet vaihtoehdot häivyttyvät pehmeästi pois (fade-out) tai siirtyvät sivuille historian "häiriöiksi".

  3. Karusellin muut valitsematta jääneet vaihtoehdot (sibling options) kuroutuvat ja liukuvat sivuun ja ylös asettuen uuden otsikkopilven sivuille pienemmiksi, himmeiksi ”historiavaihtoehdoiksi” (previous-step options).

  4. Uuden vaiheen uudet päätösvaihtoehdot (karusellin pilvet) ja ”Kirjoita oma päätös” -vaihtoehto materialisoituvat/kasvavat (ease-in & scale-up) keskelle 3D-kehää tyhjästä, ikään kuin ne tiivistyisivät sumusta.

  5. Vasemman (`Threats`) ja oikean (`AI analysis`) sivupaneelin sisältö ei vaihdu lennosta, vaan vanhat tekstit feidautuvat ulos, ja uudet riskit sekä analyysit liukuvat/porrastuvat (staggered transition) pehmeästi sisään.

- **Paneelien dynaamisuus:** Sivupaneelien dynaamiset listat ja avaustoiminnot (kuten `Data`-näkymän aukeaminen alhaalta tai uuden uhan laajentuminen) tapahtuvat pehmeästi joustavalla fysiikalla (esim. `spring physics`, `transform: translate3d`). Mikään teksti tai elementti ei vain ilmesty ruudulle, vaan ne hiipuvat (opacity fade) ja asettuvat dynaamisesti paikoilleen.

---

## 3. Backend-arkkitehtuuri ja päätöksenteon laajentaminen

### A. Strategiset päätökset eivät ole vain fyysisiä – merkittävä muutos backendiin

- Strategiset vaihtoehdot eivät saa rajoittua fyysisiin investointiin tai sijaintipäätöksiin (kuten *logistiikkakeskuksen perustaminen*).

- Backendin täytyy generoida ja käsitellä tasavertaisina strategisina valintoina esimerkiksi:

  - **Henkilöstö- ja palkkauspäätökset (HR & rekrytointi):** esim. paikallisen maajohtajan ja myyntitiimin rekrytointi vs. nykyisen organisaation hajautettu malli, avainosaajien houkuttelu, tiimirakenteen muutos tai ulkoistetun työvoiman käyttö.

  - **Kieli- ja kulttuurivalinnat:** esim. suomenkielisen asiakasrajapinnan, tuen ja dokumentaation rakentaminen vs. pelkällä englannilla operoiminen paikallisessa markkinassa.

  - **Juridiset, hallinnolliset ja sopimustekniset valinnat:** esim. paikallisen tytäryhtiön perustaminen, työlainsäädännön ja työehtosopimusten (TES) reunaehdot, tietosuoja- ja viranomaisvaatimukset sekä kumppanisopimusten sitovuus.

- **Vaikutus backendin logiikkaan:** Tämä muutos vaikuttaa backendiin merkittävästi. Päätöspuun haarautuminen (siirtymä päätöksestä A päätökseen B), todennäköisyyksien laskenta, sidosryhmämallinnus sekä `Uhat`- ja `Data`-tuotokset eivät voi perustua pelkkään kapasiteetti- tai kustannuslaskentaan. Backendin on mallinnettava **organisaation sisäistä kitkaa, osaajapulaa, kielimuuria, juridista viivettä ja sidosryhmien (työntekijät, toimittajat, kumppanit) reaktioita** osana jokaista kierrosta.

### B. Backendin kolmijako + piilotetut maailmakuvat

- Backendin tulee jaotella simulaation tulokset selkeästi **kolmeen pääryhmään**:

  1. **`Päätökset`** (moniulotteiset strategiset ratkaisuvaihtoehdot – sekä fyysiset että henkilöstö-, kieli-, laki- ja kumppanuuspäätökset – ja niiden toteutumistodennäköisyydet)

  2. **`Uhat`** (uhkakuvat, sokeat pisteet ja niihin suoraan upotetut maailmakuvat)

  3. **`Data`** (läpinäkyvät perustelut, oletukset, sidosryhmävaikutukset ja päättelyketju)

- Taustalla generoidaan ja ylläpidetään edelleen erilaisia **maailmakuvia** (makro-, työmarkkina-, sääntely- ja toimintaympäristöskenaarioita), mutta **niitä ei esitellä omana erillisenä valintanäkymänään**.

### C. Maailmankuvan valinnan poisto käyttöliittymästä

- **Poista UI:sta kokonaan ominaisuus/valitsin, jolla käyttäjä valitsee missä maailmakuvassa ollaan.**

- Käyttäjä etenee sen sijaan **suoraan yhdestä päätöksestä seuraavaan** (valittu päätös määrittää suoraan seuraavan päätösvaiheen tilanteen ja uudet vaihtoehdot).

- Taustalla olevat **maailmakuvat upotetaan suoraan osaksi `Uhat`-osiota**, jossa ne konkretisoivat erilaisia kehityskulkuja ja riskejä.

---

## 4. Hiukkaspilvien fysiikka ja interaktiivisuus (Kaikki pilvet reagoivat)

Toteuta yhtenäinen hiukkasrenderöinti (HTML5 `<canvas>` tai WebGL), jota käytetään **sekä yläreunan otsikkopilvessä että jokaisessa karusellin vaihtoehtopilvessä**. Jokaisen pilven tulee käyttäytyä jatkuvasti seuraavasti:

1. **Jatkuva, rauhoittava taustaliike (Ambient Idle Motion - AINA AKTIIVINEN):**

   - Valkoisten pisteiden (`#FFFFFF` vaihtelevalla peittävyydellä `0.25–0.95`) on leijuttava jatkuvasti hitailla, orgaanisilla ja rauhallisilla radoilla (Perlin noise- tai siniaaltosiirtymä `±1px–2.5px` ja hidas `3–5 sekunnin` hengityssykli).

   - Liikkeen on oltava luonnollista ja elävää, ei kaoottista, jotta käyttöliittymä tuntuu jatkuvasti hengittävän, vaikka hiiri ei liikkuisi.

2. **Hiiren lähestymisen reaktio (Vibrating & Smooth Expansion):**

   - Seuraa hiiren etäisyyttä d kunkin pilven keskipisteestä (aktiivinen reaktioalue on 1.35Rbase).

   - **Tärinä (Vibration):** Kun hiiri tulee reaktioalueelle, hiukkaset alkavat väristä hienojakoisesti ja nopeasti (`±1px–2.5px` mikrovärinä), ja tärinän voimakkuus kasvaa sitä mukaa, mitä lähemmäs hiiri tulee.

   - **Laajeneminen (Smooth Expansion):** Samaan aikaan koko pilven halkaisija laajenee sulavasti (esim. `1.15x–1.20x` alkuperäisestä) käyttäen exponentiaalista pehmennystä (esim. `scale += (target - scale) * 0.08`), jolloin hiukkaset leviävät pehmeästi laajemmalle ja pilvi tuntuu joustavalta.

3. **Hiiren poistuminen (Settle & Contraction):**

   - Kun hiiri siirtyy pois reaktioalueelta, nopea värinä vaimenee sulavasti pois, hiukkaset palaavat rauhalliseen taustaliikkeeseen, ja pilvi supistuu/asettuu takaisin alkuperäiseen kokoonsa ilman hyppäyksiä.

---

## 5. Komponenttikohtainen käyttöliittymäspesifikaatio

### A. Yläreunan otsikkorivi — Valittu päätöspilvi + Historian valinnat

- **Keskimmäinen otsikkopilvi:** Näytä aktiivinen/viimeksi tehty päätös (esim. `Contract a Finnish 3PL warehouse`) ylhäällä keskellä, laajan ja pehmeän **elliptisen hiukkaspilven** sisällä, jossa on päällä jatkuva fysiikkaliike ja hiirireaktio.

  - **Sääntö:** Älä näytä mitään erillistä `"Title"`-, `"Situation"`- tai `"Selected"`-selitetekstiä otsikon yläpuolella.

- **Sivuilla olevat historiavaihtoehdot (Flanking Previous-Step Options):**

  - Otsikkopilven **vasemmalla ja oikealla puolella** näkyvät ne vaihtoehdot, jotka olivat edellisessä vaiheessa tarjolla, mutta joita käyttäjä ei valinnut (esim. `Launch own logistics operations` vasemmalla ja `Consolidate Nordic hubs` oikealla).

  - Nämä näytetään pieninä, huomattavan himmeinä ja matalan peittävyyden (opacity) hiukkasina tai pelkistettyinä teksteinä otsikon sivuilla. Ne säilyttävät päätöshistorian kontekstin dynaamisesti ja luonnollisesti.

### B. Keskiosan 3D-karuselli pyöreän pöydän muodossa

1. **3D-perspektiivi:**

   - Aseta päätösvaihtoehdot **vaakasuoralle 3D-ellipsille** (pyöreä pöytä), jota katsotaan loivasti yläviistosta, etureunalta käsin.

   - Etualalla oleva vaihtoehto on suurin ja tarkin, kun taas sivummalla ja taempana olevat vaihtoehdot kaartuvat kauemmas pienempinä ja himmeämpinä.

2. **Kuvallinen skaalaus – EI NUMEROITA PILVIIN:**

   - Älä piirrä pilville pyöreitä ääriviivoja, äläkä **missään tapauksessa näytä todennäköisyyslukuja, desimaaleja tai prosentteja pilvien sisällä** (poista kaikki odds-luvut, kuten `0.6` tai `0.4`).

   - Kommunikoi jokaisen vaihtoehdon todennäköisyys/painoarvo **ainoastaan pilven fyysisen koon ja hiukkastiheyden avulla** (suosituin vaihtoehto on iso ja tiheä hiukkassumu, epävarmin on pieni ja harva pilvi).

   - Pilven keskellä näkyy **ainoastaan päätöksen nimi** (esim. `Hire Finnish country manager`, `Register a Finnish branch (sivuliike)`).

3. **Karusellin pyöritys & Navigointi:**

   - Aseta erittäin hienovaraiset, ohuet sivunuolet (`<` ja `>`) keskialueen vasempaan ja oikeaan reunaan.

   - Sivunuolten tai minkä tahansa taempana olevan pilven klikkaus pyörittää 3D-kehää dynaamisesti ja sulavasti (motion ease-out) tuoden valitun vaihtoehdon etualalle.

   - Etualalla olevan aktiivisen pilven klikkaus käynnistää dynaamisen sivunvaihtoanimaation (Phase Transition, ks. osio 2) ja vie käyttäjän suoraan seuraavaan päätösvaiheeseen.

4. **"Kirjoita oma päätös" -vaihtoehto karusellissa:**

   - Karusellissa on **yksi oma varattu pilvipaikka**, jonka sisällä on pelkistetty tekstikenttä placeholder-tekstillä **`Write your own decision`** (oranssi/valkoinen alleviivaus hiukkasutun keskellä).

   - Kenttä on vain interaktiivista kirjoittamista varten, eikä sen tarvitse lähettää tietoa tai käynnistää simulaatiota.

### C. Vasen paneeli — `Threats` Symmetrisenä sivupaneelina

- Rakenna **far left** -reunaan kokokorkea, tyylikäs ja tumma sivupaneeli (`~280px–340px` leveä, hienovarainen `1px solid rgba(255,255,255,0.12)` -rajaviiva oikeassa reunassa), joka vastaa täysin oikeanpuoleisen `AI analysis` -paneelin visuaalista ilmettä, asettelua ja fonttikokoja.

- **Sisältö (`Threats` & Maailmakuvat):**

  - Näytä aktiiviset uhat, johdon sokeat pisteet ja sidosryhmävaikutukset (työntekijät, toimittajat, kumppanit, HR/kieli/laki-esteet).

  - Upota ja esitä backendin **maailmakuvat** (esim. *Macro Scenario A: Stricter regulation...*) suoraan osana tätä `Threats`-osiota havainnollistamaan, miten laajempi toimintaympäristö vaikuttaa riskeihin.

### D. Oikea paneeli — `AI Analysis` & Kysymyskenttä

- Symmetrinen, kokokorkea ja tumma sivupaneeli **far right** -reunassa (`~280px–340px` leveä, hienovarainen `1px solid rgba(255,255,255,0.12)` -rajaviiva vasemmassa reunassa):

  1. **Yläosa — Tilanneanalyysi:** Näytä napakka tekoälyn arvio nykytilanteesta (esim. `NOT POSSIBLE YET` esteet, `Keep in mind now` huomiot sekä `RISK` ja `WEAK SPOT` -tunnisteet `#FF6B00`-väreillä).

  2. **Alaosa — Kysymyskenttä:** Aseta analyysin alle avoin ja tyylikäs tekstikenttä (placeholder `"Ask a question about this situation..."` ja pieni oranssi lähetysnuoli), jossa voi sparrata tilannetta.

### E. Kulmapainike keskialueella — `Data`

- Aseta minimalisti-tyylinen `Data`-painike keskialueen **oikeaan alanurokkaan** (juuri oikeanpuoleisen sivupaneelin rajaviivan vasemmalle puolelle).

- Painikkeen klikkaus avaa dynaamisesti nousevan tai laajenevan (smooth ease-in drawer) paneelin, jossa esitellään päätösten ja todennäköisyyksien taustatiedot, oletukset ja käytetty data.

---

## 6. Tarkistuslista valmiuden varmistamiseksi

- [ ] Koko näytön kattava dynaaminen ja elävä kolmialuerakenne: `Threats`-vasen paneeli, `#000000` päätösalue, `AI analysis` -oikea paneeli.

- [ ] Kaikki siirtymät (erityisesti vaiheen vaihtuminen uuteen klikkauksen jälkeen) tapahtuvat dynaamisesti ja pehmeästi (häivytykset, zoomaavat liikeradat ja parven siirtymät).

- [ ] Top-Center näyttää valitun päätöksen elävän pilven sisällä, ja sen vasemmalle sekä oikealle puolelle on dynaamisesti asetettu edellisessä vaiheessa valitsematta jääneet historiavaihtoehdot.

- [ ] Karusellin ja otsikon kaikki pilvet liikkuvat jatkuvasti rauhallisesti, ja hiiren vieminen lähelle saa ne värisemään ja laajenemaan dynaamisesti.

- [ ] Pilvistä on poistettu kokonaan luvut ja prosentit (ei odds-numeroita). Painoarvo ja todennäköisyys välittyvät vain pilven koosta ja hiukkastiheydestä.

- [ ] Vasen `Threats`-sivupaneeli on symmetrinen oikean AI-paneelin kanssa ja sisältää taustalla vaikuttavat maailmakuvat upotettuina.

- [ ] `Data`-painike on sijoitettu oikeaan alareunaan, ja se avaa dynaamisesti liukuvan overlay-näkymän.

- [ ] Git-konfliktit vältetään tarkistamalla status aina ennen pushaamista.
