# Brace: research brief (preventive counterpart to Rubble Run)

Researched 2026-12-16 with web search plus direct reads of the FEMA P-154 forms PDF, the Google Map Tiles policy page, the Microsoft building-footprints repo and the Mapillary blog. **[UNVERIFIED]** marks claims that rest only on a search snippet or a secondary source, or that I could not confirm. Licences change, so re-check every data licence before you ship.

---

## 1. Comparable games and citizen-science projects

| Project | What it did | Scale | Quality control | Lesson for Brace |
|---|---|---|---|---|
| **UNDRR Stop Disasters!** | Browser strategy game: as a "disaster risk manager" you spend a budget to prevent tsunami, earthquake, flood, wildfire or hurricane losses in 10–20 min ([UNDRR](https://www.undrr.org/children-and-youth/stop-disasters-game)) | "Viewed over 2 million times" in 2025. That counts views, not unique players ([UNDRR year in review](https://www.undrr.org/quick/101403)). 11 languages, ages 9–17 ([UNDRR](https://www.undrr.org/quick/97542)) | None, because it is education only and collects no data | It is the clearest precedent for the "spend scarce resources before the quake" loop, and UNDRR distributes and features it. Brace's new element is real data collection on real terrain. |
| **MapSwipe** (MSF/HeiGIT/Red Cross) | Swipe satellite tiles (and, since 2025, Mapillary street images) for yes/no/maybe | 190M swipes, 101K volunteers, 1,739 projects by May 2025 ([Mapillary blog](https://blog.mapillary.com/update/2025/05/25/mapswipe-mapillary-integration)). A later diary says 136K contributors and 216M swipes ([OSM diary](https://api.openstreetmap.org/user/bluestarfish/diary/409036)) | Redundancy: ≥3 volunteers see each street image ([Mapillary blog](https://blog.mapillary.com/update/2025/05/25/mapswipe-mapillary-integration)). Agreement is measured with Scott's Pi, plus a per-user score of how often the user matches the final result ([MapSwipe data docs](https://github.com/mapswipe/python-mapswipe-workers/blob/dev/docs/source/data.md)). A 2016 pre-study reportedly found ~98% reliability once 4 volunteers agreed [UNVERIFIED, snippet] ([HeiGIT slides](https://giscienceblog.uni-heidelberg.de/wp-content/uploads/2017/05/mapswipe_msf_scientific_day.pdf)). Disagreement sends a task to more users ([same](https://giscienceblog.uni-heidelberg.de/wp-content/uploads/2017/05/mapswipe_msf_scientific_day.pdf)) | **This is the closest model for Brace's "spot the feature" mode.** Use binary or near-binary micro-tasks with adaptive redundancy. The new street-image mode already exists, so Brace could partner with MapSwipe rather than compete. |
| **Tomnod** (DigitalGlobe/Maxar) | Tag satellite tiles. Best known for the 2014 MH370 search | "Over 8 million" joined the MH370 campaign and tagged ~1,007,750 km² ([Maxar blog](https://blog.maxar.com/earth-intelligence/2014/crowdsourcingmalaysianflightthankyou)) | Several volunteers saw the same area, and tags were checked for overlap ([Wikipedia](https://en.wikipedia.org/wiki/Tomnod)) | **Partly a failure.** The plane was never found by the crowd. Overload crashed the site ([NPR](https://www.npr.org/sections/thetwo-way/2014/03/11/289119521/people-overload-website-hoping-to-help-search-for-missing-jet)). Crowdsourcing stopped around 1 Aug 2019 ([Wikipedia](https://en.wikipedia.org/wiki/Tomnod)), likely because a single company sponsored it [UNVERIFIED reason]. The Nepal 2015 results were shared under CC licence, and OSM volunteers proposed using only *high-agreement* damage tags ([HOT list](https://lists.openstreetmap.org/pipermail/hot/2015-April/008378.html)). Lesson: a spike of attention is not a dataset, so plan for load and for an owner that outlives one company. |
| **Zooniverse** | Generic citizen-science classification platform | Claimed >1M volunteers by 2015 ([CRA slides](https://cra.org/cra/wp-content/uploads/sites/10/2015/08/Fortson.pdf)). Participation is very skewed (mean Gini 0.82; median volunteer did 33 classifications) ([Planet Hunters TESS](https://arxiv.org/pdf/2011.13944)) | "Retirement" rules: fixed counts such as 8/10/15 by agreement ([same](https://arxiv.org/pdf/2011.13944)). The SWAP Bayesian approach weights volunteers by calibrated skill and retires subjects about 5× faster ([arXiv 1903.07776](https://arxiv.org/pdf/1903.07776)) | Use SWAP-style skill weighting. Expect about 1% of players to produce most of the labels. |
| **Building Detective** (UC Berkeley SimCenter on Zooniverse) | Volunteers annotate street-view building images to train **BRAILS**, an AI building-inventory tool for earthquake, hurricane and tsunami simulation ([Berkeley CE](https://ce.berkeley.edu/news/2536)) | Numbers not published on that page | Zooniverse consensus | **The closest precedent for Brace's CV-label goal.** Contact SimCenter: they already have the label schema and the training pipeline. |
| **HOT Tasking Manager** | Mapping buildings and roads in OSM | — | Two-stage process: mapping, then validation by experienced validators, with team restrictions ([HOT docs](https://hotosm.github.io/tasking-manager/validation)). Comments for feedback and an escalation path for problem users ([OSM wiki](https://wiki.openstreetmap.org/wiki/Humanitarian_OSM_Team/Working_groups/Data_Quality_Control_and_Assurance/Problem_User_Escalation)) | Promote proven players to "validator" status. Validation is a progression reward, not a chore. |
| **Foldit / EyeWire** (GWAP precedents) | Protein folding; neuron tracing | Foldit: ~230K players. Scores were based on a real energy function but multiplied up to feel like game scores ([Das et al. review](https://riedel-kruse.arizona.edu/sites/default/files/2021-08/Das%20Discovery%20Game%20Review%20ANN%20REV%20BD%202019.pdf)); 57K players behind the 2010 *Nature* paper ([Nature](https://www.doi.org/10.1038/NATURE09304)). EyeWire ~82K participants, "far fewer" than mainstream games [UNVERIFIED, snippet] | The game works as a **funnel to find a few expert players** ([same review](https://riedel-kruse.arizona.edu/sites/default/files/2021-08/Das%20Discovery%20Game%20Review%20ANN%20REV%20BD%202019.pdf)) | Design for a few thousand dedicated players, not millions. Tie the score to the real objective. |
| **CEDAS (Italy)** | About 320 high-school students filled in >6,000 seismic-exposure building forms, on site or through Google Street View ([ESSS 2023](https://doaj.org/article/867bdbbf09d34500b00cc0b2ba78b3ed)) | 2021–22 | Structured questionnaire | **This proves the schools edition works:** teenagers can collect RVS-style exposure data. |
| **Earthquake prep games** | Cascadia 9.0 (Lewis & Clark): players spent longer on the task and downloaded more prep information afterwards ([L&C](https://lclark.edu/live/news/49588-shaking-up-disaster-preparedness-with-video-games)). Tanah (IFRC GDPC/UNESCO) ([App Store](https://apps.apple.com/app/id1032692297)). Shelter GO, a location-based game for learning evacuation shelters ([Tokushima U.](https://tokushima-u.repo.nii.ac.jp/record/2011807/files/mti_7_6_59.pdf)). Everscape, a TU Delft/NII earthquake–tsunami evacuation-choice game with 25 participants ([phys.org](https://phys.org/news/2016-12-game-researchfleeing-earthquake.amp)) | Small studies | — | There is evidence of behavioural uplift. I found **no** game that collects evacuation routes from players at scale. That gap is real but unproven territory. |

**What worked:** micro-tasks; redundancy plus agreement metrics; skill-weighted consensus; a game used as a funnel to find experts; NGO partners who actually consume the output.
**What failed:** attention spikes without durable ownership (Tomnod); unvalidated imports; long tutorials. The heavy participation skew means average-player data quality is low.

**Gold-standard questions:** I found no published gold-standard design for MapSwipe or EyeWire. The standard practice is to seed about 5–10% of known-answer tiles labelled by an expert, use them to estimate each player's skill, and feed that into SWAP-style weighting ([arXiv 1903.07776](https://arxiv.org/pdf/1903.07776)). The 5–10% figure is my recommendation, not a sourced number.

---

## 2. Visible seismic-risk features

**Primary source.** FEMA P-154 (3rd ed., 2015) is a sidewalk survey. The Level 1 form deducts for "Severe" and "Moderate" vertical irregularity and for plan irregularity. In Very High seismicity it lists Pounding, "Falling Hazards from Taller Adjacent Building", unbraced chimneys, heavy cladding, **parapets** and appendages ([FEMA P-154 forms PDF](https://atcouncil.org/images/FEMA%20P-154DataCollectionFormsThirdEdition.pdf)). Level 2 modifiers (Very High seismicity) from the same PDF:
- Non-wood soft story ("length of lateral system at any story <50% of that above, or story height >2.0× the story above"): −0.7.
- Wood building open front (ground-storey openings over ≥50% of the length): −0.9.
- Short column/pier: −0.4.
- Setback (outboard): −0.7.
- Split level: −0.4.
- Pounding (separation < 1.5% of the shorter building's height *and* floors misaligned by >2 ft, *or* one building ≥2 storeys taller): −0.7 each, capped at −0.9. "End of block": −0.4.

The reference guide also gives a rule of thumb for pounding gaps: less than 2 in × storeys of the shorter building in Very High seismicity.

**Other frameworks**
- **EMS-98** puts building types into vulnerability classes A–F. Adobe and rubble stone are the most vulnerable. RC without seismic design sits around C, and well-designed RC around D–E. Damage grades run 0–5 ([EMS-98 monograph](https://sid.ipe.muni.cz/ems-98_eng.pdf)).
- **GEM Building Taxonomy v2.0** has 13 attributes, including height, structural irregularity, lateral load-resisting system and roof ([USGS pub](https://pubs.usgs.gov/publication/70058718); [GEM PDF](https://cloud-storage.globalquakemodel.org/public/wix-new-website/pdf-collections-wix/publications/GEM%20Building%20Taxonomy%20Version%202.0.pdf)). Use GEM strings as Brace's label schema so the labels can feed OpenQuake. I did not confirm v3 details [UNVERIFIED].
- **Deep learning on street view.** Yu, Wang, McKenna, Yu, Taciroglu, Cetiner and Law (2020, *Earthquake Eng. & Eng. Vibration*) classify soft-story buildings from street-view images and use semi-automated labelling ([U-M PDF](https://web.eecs.umich.edu/~stellayu/publication/doc/2020softStoryEEEV.pdf); [arXiv 1910.06391](https://arxiv.org/pdf/1910.06391)). The follow-up AdaLN work combines soft-story detection (street view) with roof type (satellite).
- **Turkey, Feb 2023.** The Chamber of Civil Engineers' preliminary report blamed ground floors converted to shops with infill removed, plus soft-storey and short-column effects. It notes 290,929 amnesty certificates for non-compliant buildings across the 10 affected provinces ([summary](https://worldarchitecture.org/article-links/enncn/reports-largely-reveal-poor-ground-conditions-and-material-weaknesses-in-turkey-syria-earthquake.html)). A Malatya collapse followed an attic-to-storey conversion, but whether that caused it was undetermined ([Reuters via Insurance Journal](https://www.insurancejournal.com/news/international/2023/03/06/710687.htm)).

| Feature | Why it matters | Visible from | Evidence |
|---|---|---|---|
| **Soft or weak storey** (open ground floor, shopfront, pilotis parking) | Deformation concentrates in one storey, which collapses ("pancake") | **Street** (satellite cannot see it) | FEMA P-154 Level 1 Severe VI, Level 2 −0.7/−0.9 ([PDF](https://atcouncil.org/images/FEMA%20P-154DataCollectionFormsThirdEdition.pdf)); Turkey 2023 ([summary](https://worldarchitecture.org/article-links/enncn/reports-largely-reveal-poor-ground-conditions-and-material-weaknesses-in-turkey-syria-earthquake.html)); CV feasibility ([Yu et al.](https://web.eecs.umich.edu/~stellayu/publication/doc/2020softStoryEEEV.pdf)) |
| **Added or informal storeys, setbacks** | Mass and stiffness discontinuity; often unengineered | Street (different materials or colour on top floors); satellite sometimes (height change over time) | P-154 setback −0.7 ([PDF](https://atcouncil.org/images/FEMA%20P-154DataCollectionFormsThirdEdition.pdf)); Turkey amnesty data ([summary](https://worldarchitecture.org/article-links/enncn/reports-largely-reveal-poor-ground-conditions-and-material-weaknesses-in-turkey-syria-earthquake.html)); Google Open Buildings 2.5D gives annual heights 2016–23 ([GEE](https://developers.google.com/earth-engine/datasets/catalog/GOOGLE_Research_open-buildings-temporal_v1)) |
| **Heavy rooftop mass** (water tanks, AC plant, billboards) | Raises the centre of mass; vertical mass irregularity; can topple | **Both** (satellite shows tanks well) | *Not* an explicit P-154 item. The engineering literature treats rooftop tanks as fluid–structure loads ([EPJ Conf 2026](https://www.epj-conferences.org/articles/epjconf/pdf/2026/35/epjconf_ics2mt2026_02007.pdf)). India's RVS refers to IS 1893 mass irregularity ([RCC RVS guide](https://sudawb.org/wbdma_oldversion_old/disaster/Available_tech/Rapid_Visual_Screening_RCC_Buildings.pdf)). **Weaker evidence: score it lightly.** |
| **Heavy parapets, signage, cladding, appendages** | Falling hazard to people on the street and on exit routes, even when the building stands | Street | P-154 Exterior Falling Hazards list ([PDF](https://atcouncil.org/images/FEMA%20P-154DataCollectionFormsThirdEdition.pdf)) |
| **Short columns** (partial-height infill, ribbon windows, mid-storey mezzanines) | Shear failure of the stiffened short column | Street | P-154 −0.4 ([PDF](https://atcouncil.org/images/FEMA%20P-154DataCollectionFormsThirdEdition.pdf)); Turkey report ([summary](https://worldarchitecture.org/article-links/enncn/reports-largely-reveal-poor-ground-conditions-and-material-weaknesses-in-turkey-syria-earthquake.html)) |
| **Pounding** (no gap, misaligned floors, height difference, end-of-block) | Slab hammers adjacent columns mid-height | **Both** (satellite gives gap and height difference; street gives floor alignment) | P-154 −0.7, cap −0.9 ([PDF](https://atcouncil.org/images/FEMA%20P-154DataCollectionFormsThirdEdition.pdf)); review ([Canterbury](https://ir.canterbury.ac.nz/handle/10092/4445)); Wellington survey: 357 of 450 buildings had zero separation ([VUW](https://wgtn.ac.nz/architecture/pdf/Vol_17_1_2013_July.pdf)) |
| **Unreinforced masonry / adobe** | Most vulnerable EMS-98 classes (A/B) | Street | EMS-98 ([PDF](https://sid.ipe.muni.cz/ems-98_eng.pdf)); P-154 URM basic score 0.9, among the lowest ([PDF](https://atcouncil.org/images/FEMA%20P-154DataCollectionFormsThirdEdition.pdf)) |
| **Overhangs / cantilevered upper floors** | Same mechanism as an outboard setback | Street, and satellite (roof outline larger than ground footprint) | P-154 outboard setback −0.7 |
| **Sloping site / split level** | Uneven storey stiffness | Street plus DEM | P-154 −0.4 |
| **Plan irregularity** (L, T, re-entrant corners) | Torsion | **Satellite** (footprint shape) | P-154 PL −0.5/−0.2 |

For Japan, add **pre-1981 construction** (before the shin-taishin standard). Age is not visible, so it needs a data layer [UNVERIFIED that an open per-building age layer exists for Noto]. Flood equivalents: ground-floor bedrooms, basement entrances and electrical plant at grade. Their visibility is plausible, but I found no screening-form source [UNVERIFIED].

---

## 3. Open 3D, building and terrain data for a lightweight PWA

| Source | Licence / access | Notes | Fit for a <200 KB first load |
|---|---|---|---|
| **Japan PLATEAU** (MLIT) | Open licences: government standard terms or CC BY 4.0, and some ODbL/ODC-BY ([MLIT](https://www.mlit.go.jp/plateau/open-data); [site policy](https://www.mlit.go.jp/plateau/site-policy/); [OSM wiki](https://wiki.openstreetmap.org/wiki/MLIT_PLATEAU)). Formats: CityGML, 3D Tiles, GeoPackage, FBX, OBJ | **Ishikawa: Kanazawa (LOD1 over 13,604 ha; LOD2 in an 841 ha centre) and Kaga** ([Kanazawa flyer](https://www4.city.kanazawa.lg.jp/material/files/group/27/20241026-27_PLATEAU_HACK_CHALLENGE2024_chirashi_v3.pdf); [CKAN](https://www.geospatial.jp/ckan/dataset/plateau-17201-kanazawa-shi-2020)). **No PLATEAU found for Wajima, Suzu or Nanao** [UNVERIFIED; check the portal]. Licence can vary by city (Kaga lists the Gov. Standard Terms 2.0) | Yes, **pre-baked**: extract LOD1 footprints and heights per district to a quantised binary (about 20–60 KB per few hundred buildings [estimate]) |
| **GSI tiles** (elevation, photo, hazard) | GSI content terms: PDL1.0 by default; attribute "出典:国土地理院ウェブサイト" and state any processing ([GSI terms](https://www.gsi.go.jp/kikakuchousei/kikakuchousei40182.html)). CC BY 4.0 compatibility was stated in 2016 ([NDL](https://current.ndl.go.jp/car/30564)) | DEM5A/5B/10B elevation tiles, distributed as .txt ([e-Gov](https://data.e-gov.go.jp/data/en/dataset/mlit_20140919_3046/resource/411b7bd1-32df-4753-86a4-dccee6e8f7c2)). A PNG variant exists [UNVERIFIED]. **Post-Noto 2024 DSM from aerial photos, 1 m, not survey-grade** ([GSI](https://www.gsi.go.jp/johofukyu/johofukyu240122_00001.html)) | Yes. Bake a 64×64 height grid per district |
| **GSI evacuation sites** | Gov't data under the GSI terms; CSV, GeoJSON and GeoJSON tiles ([GSI](https://www.gsi.go.jp/bousaichiri/hinanbasho.html)) | Only sites the municipalities registered and consented to publish | Yes (tiny) |
| **Japan flood zones** | Hazard Map Portal (重ねるハザードマップ) for viewing ([GSI](https://www.gsi.go.jp/bousaichiri/bousaichiri61053.html)). National Land Numerical Info A31 for downloads; **terms vary by issuing body** ([A31 spec](https://nlftp.mlit.go.jp/ksj/gml/product_spec/KS-PS-A31-v5_0.pdf)) | Tile reuse terms not confirmed [UNVERIFIED] | Yes once licence is confirmed |
| **J-SHIS** (NIED) seismic hazard | Free download plus Web API. Terms: no unlawful use, no liability; NIED asks for copies of publications ([J-SHIS terms](https://www.j-shis.bosai.go.jp/en/agreement); [API](https://www.j-shis.bosai.go.jp/en/api-list)) | 250 m mesh probabilities and site amplification | Yes. Bake mesh values per district |
| **OpenStreetMap buildings** | ODbL. A game is a "Produced Work". Attribution must be visible without interaction ("© OpenStreetMap contributors"); a splash screen was historically allowed for games ([OSMF FAQ](https://osmfoundation.org/wiki/Licence_and_Legal_FAQ); [attribution](https://osmfoundation.org/wiki/Attribution)). **Do not hot-link tile.openstreetmap.org** in a product | Global and uneven. `building:levels` is often missing | Yes, pre-baked. **Labels you add to OSM become ODbL** |
| **Overture buildings** | ODbL, because it includes OSM ([Overture docs](https://docs.overturemaps.org/guides/buildings)) | Merges OSM, Microsoft and Google; GeoParquet | Yes (bake) |
| **Microsoft Global ML Building Footprints** | **CDLA Permissive 2.0** (I checked the repo; earlier releases were ODbL). Some heights included; 41M Japan buildings added in 2023 ([GitHub](https://github.com/microsoft/GlobalMLBuildingFootprints)) | | Yes |
| **Google Open Buildings 2.5D Temporal** | CC BY 4.0 **or** ODbL, user's choice ([GEE](https://developers.google.com/earth-engine/datasets/catalog/GOOGLE_Research_open-buildings-temporal_v1)) | Global South only (Africa, South and SE Asia, LatAm). **Annual heights 2016–23: useful for spotting "added storeys"**. Not Japan, US or Taiwan | Yes |
| **Google Photorealistic 3D Tiles** | **Forbidden for this use.** "Must not pre-fetch, index, store, or cache any Content". Offline use prohibited. Objects must not be "extracted, traced, or otherwise derived" from the tiles. Google logo required ([Google policy](https://developers.google.com/maps/documentation/tile/policies)) | Pay-per-use API | **No.** Breaks pre-baking, offline PWA and label derivation |
| **Taiwan** | NLSC data partly under Open Government Data License v1.0; other web services under the Taiwan Map Service ToU; recent 3D building releases are **sold** ([MOI](https://www.moi.gov.tw/english/News_Content.aspx?n=7627&s=340854); [OGDL](https://data.gov.tw/license)) | Check per product | Use OSM/Overture instead |
| **Indonesia** | InaRISK (BNPB/UNDP), ArcGIS REST; no explicit licence found ([PreventionWeb](https://www.preventionweb.net/quick/96861)) [UNVERIFIED] | | Ask BNPB first |
| **California / US** | USGS 3DEP lidar and DEMs are **public domain** (USGS: "All 3DEP products are public domain"; AWS Entwine bucket) ([AWS registry](https://registry.opendata.aws/usgs-lidar/)). FEMA NFHL via ArcGIS REST and Map Service Center ([FEMA](https://hazards.fema.gov/femaportal/wps/portal/NFHLWMS)). **SF Soft-Story Properties list** on DataSF, PDDL ([data.gov](https://catalog-old.data.gov/dataset/soft-story-properties)) | | Yes. **The SF list is a ready-made ground truth for soft-story labels** |
| **Street-level imagery** | Mapillary: CC BY-SA ([help](https://help.mapillary.com/hc/en-us/articles/115001770409-Licenses)). KartaView: CC BY-SA 4.0 ([OSM wiki](https://wiki.openstreetmap.org/wiki/KartaView)) | ShareAlike means derived image crops must stay CC BY-SA. Labels as facts are arguably not derivative [UNVERIFIED legal view] | Load lazily per task; never in the first load. **Avoid Google Street View for labels**: same derivation restrictions [UNVERIFIED for GSV-specific terms] |

**Recommended architecture.** A build script bakes per-district binaries (footprint plus height plus a J-SHIS/flood cell plus evacuation, hospital and road graph) into the existing Canvas 2D point-cloud renderer. Load the first district only (about 50–100 KB). Fetch Mapillary thumbnails on demand for labelling tasks. Show attribution on the start screen and in a corner during play.

---

## 4. Evacuation and triage data

- **Japan evacuation sites:** GSI publishes designated emergency evacuation sites, classified by hazard type (flood, earthquake, tsunami, etc.), as CSV and GeoJSON ([GSI](https://www.gsi.go.jp/bousaichiri/hinanbasho.html); [GeoJSON tiles on e-Gov](https://data.e-gov.go.jp/data/en/dataset/mlit_20140919_3046/resource/b1deaf8b-ed55-40d2-a72b-ed538e42b200)). The hazard-type flags map directly onto "is this shelter safe for *this* scenario?" gameplay.
- **Japan hospitals:** MHLW "医療情報ネット" open data covers hospitals, clinics and pharmacies, split into facility and department/hours tables, labelled CC BY on e-Gov ([MHLW](https://www.mhlw.go.jp/stf/seisakunitsuite/bunya/kenkou_iryou/iryou/newpage_43373.html); [e-Gov](https://data.e-gov.go.jp/data/en/dataset/iryou_teikyouseido_mhlw/resource/af88450b-049c-4deb-8dc9-327312d877e1)). Fields for bed counts, ICU or dialysis: [UNVERIFIED; download and inspect].
- **Dialysis:** Japan had about 4,458 dialysis facilities at end-2018. JADP has run a Disaster Information Network since 2000, but I found **no open facility dataset** ([PMC](https://pmc.ncbi.nlm.nih.gov/articles/PMC7803413)). Use OSM `healthcare:speciality=dialysis` where tagged, or **synthetic** patient loads. Synthetic is better anyway, because it avoids implying real patient locations.
- **Global health facilities:** healthsites.io, ODbL ([DPG](https://www.digitalpublicgoods.net/r/global-healthsites-mapping-project)).
- **US hospitals:** the HIFLD Open portal was **deactivated 26 Aug 2025**; layers are archived on DataLumos ([Data Rescue Project](https://www.datarescueproject.org/hifld-data-saved/); [DataLumos](https://www.datalumos.org/datalumos/project/239108/)).
- **Games or crowds for route planning:** I found no study that crowdsources evacuation routes through a game. The adjacent work covers route-choice behaviour (Everscape), shelter awareness (Shelter GO) and agent-based evacuation with game engines ([Zushi tsunami ABM](https://dl.ifip.org/hal-04082626v1); [ESCAPE-SG](https://ceur-ws.org/Vol-3813/12.pdf)). Brace's routes are therefore best framed as **human plans compared against a shortest-path baseline under simulated blockage**: a research contribution, not operational advice.
- **Road blockage model:** treat the probability that a road is blocked as a function of the risk scores of adjacent buildings, road width and collapse height. My design suggestion is to take the width and collapse-height terms from fragility-based debris models in the literature [UNVERIFIED that a specific open model exists].

---

## 5. Name check (quick: not a legal clearance)

| Name | Conflicts found |
|---|---|
| **Brace** | **CDC "BRACE" (Building Resilience Against Climate Effects)**, a public-health resilience framework in the same domain ([CDC](https://www.cdc.gov/climate-health/php/brace)). App Store: *Learn to Brace* (airline crash-position game, Univ. of Udine) ([App Store](https://apps.apple.com/mg/app/learn-to-brace/id843255279)), *Trauma Brace* (mental health) ([App Store](https://apps.apple.com/us/app/trauma-brace/id1575804297)), *Braced* (fitness) ([Play](https://play.google.com/store/apps/details?id=app.getbraced)). No earthquake game named Brace found. The single common word is hard to trademark or own in search. **Usable with a modifier, e.g. "Brace: Before the Quake".** |
| **Shore Up** (proposed) | No exact game or app found in a quick web search. Nearest names: "Shore Stack" ([itch.io](https://retsullivan.itch.io/shore-stack)) and "Shoretiles" (Steam) [quick check only]. Means to support a structure. |
| **Plumbline** (proposed) | No game or app found in the earthquake space. Evokes vertical alignment and soft-storey checks. Religious connotation in English [note]. |
| **Kaname / 要石 Kanameishi** (proposed, Japan-first) | The keystone that pins the earthquake catfish Namazu in Japanese folklore [UNVERIFIED source not fetched]. "Kanameishi" is also a well-known Touhou fan character (Tenshi) [UNVERIFIED]. **Not checked** in app stores. |
| Rejected | *Holdfast* (Steam war shooter ([Moby](https://www.mobygames.com/game/holdfast-nations-at-war))); *Fault Line* (earthquake tracker app ([App Store](https://apps.apple.com/us/app/id6476166594))); *Quakeline* (Istanbul game [snippet]) |

Next step: USPTO TESS, EUIPO and J-PlatPat class 9/41 searches, plus domain and handle availability.

---

## 6. Launch and marketing (solo founder)

**Channels**
- **Reddit.**
  - r/gamedev allows self-promotion only in weekly threads (Screenshot Saturday, Feedback Friday, Marketing Monday) ([Gamezebo](https://www.gamezebo.com/game-development/how-to-get-reddit-to-notice-your-game/)).
  - r/WebGames requires browser-playable games with no download and no "webtoys". Reposts must wait 3 months ([wiki mirror](https://axebps-redlib.hf.space/r/WebGames/wiki/index)). Its self-promo rule is not confirmed [UNVERIFIED: read the sidebar].
  - r/indiegames bans fast for accounts that only self-promote ([presskit.gg](https://presskit.gg/field-guides/reddit-marketing-indie-games)).
  - Do not cross-post the same GIF to several subreddits within an hour ([same](https://presskit.gg/field-guides/reddit-marketing-indie-games)).
  - Also worth trying: r/civictech, r/gis, r/openstreetmap, r/earthquakes, r/japan (strict), r/CERT. Rules for these are unverified.
- **X / Bluesky / LinkedIn.** Daily build-in-public clips. A 10-second "spot the soft storey" GIF is the hook. Showing your face (short talking-head explainers) builds trust for a safety product. I found no source that quantifies this [opinion].
- **Facebook groups.** Local CERT groups, Japanese 防災士 communities and OSM country groups. Post as a volunteer asking for feedback, not with ads.

**Country sequencing**
- Hypercasual CPI: Japan iOS about $1.31 / Android $1.60; UK about $1.14 / $1.03; India about $0.13 / $0.03; US iOS about $1.96 ([AppsFlyer benchmarks](https://www.appsflyer.com/?p=549948)). Global CPI rose 30% YoY to $0.56 ([Adjust 2025](https://gamedevreports.substack.com/p/adjust-mobile-games-insights-report)).
- **Rationale:** run creative tests cheaply in India and Indonesia (high-seismicity countries that also fit the "games for good" story), but **seed labelling quality in Japan and the US/CA**. Those markets have ground truth (SF soft-story list, PLATEAU), modern phones and institutional partners.
- Japan has the highest D1 retention, around 25% ([AppsFlyer via search](https://www.appsflyer.com/?p=549948)) [UNVERIFIED attribution].
- **Do not rely on paid acquisition.** Labels need engaged players, not installs.

**Education / recruiting edition**
- **Japan.** MEXT circulates MLIT's 防災学習ポータル (card games, guidebooks) and FDMA's e-College quiz videos to schools ([MEXT notice](https://www.mext.go.jp/content/20250501-mxt_kyousei02-000042299_2.pdf)). Bousai education sits inside social studies, science and integrated study ([same](https://www.mext.go.jp/content/20250501-mxt_kyousei02-000042299_1.pdf)). Package Brace as a 45-minute lesson: survey your school street, then plan an evacuation, aligned to those slots.
- **US.** CERT Basic Training is FEMA's core volunteer course, and local programmes are run by fire, police and emergency management ([FEMA CERT](https://fema.gov/cert)). Offer a "CERT module" that exports a P-154-style sidewalk checklist.
- **Italy** has a proven student precedent ([CEDAS](https://doaj.org/article/867bdbbf09d34500b00cc0b2ba78b3ed)).

**Grants and partners**
- GFDRR Challenge Fund: past calls offered US$100–200K ([GFDRR](https://www.gfdrr.org/en/challengefund)). Check the current round.
- HOT Open Mapping Hub Asia-Pacific: microgrants and booster grants; the 2025 grantees were announced 14 Dec 2025 ([OSM blog](https://blog.openstreetmap.org/2025/12/14/announcing-the-2025-microgrant-program-grantees/); [wiki](https://wiki.openstreetmap.org/wiki/Humanitarian_OSM_Team/Open_Mapping_Hub_-_Asia_Pacific/Booster_Grants)).
- 510 (Netherlands Red Cross data unit), now within the "RED" platform ([ORTEC](https://ortec.com/en/insights/ortec-and-510)).
- UNDRR, which distributes Stop Disasters ([UNDRR](https://www.undrr.org/children-and-youth/stop-disasters-game)).
- Berkeley SimCenter (Building Detective / BRAILS).
- HeiGIT (MapSwipe).
- Japan: MLIT PLATEAU hackathons and "PLATEAU AWARD" [UNVERIFIED current call]; Kanazawa runs PLATEAU hack events ([flyer](https://www4.city.kanazawa.lg.jp/material/files/group/27/20241026-27_PLATEAU_HACK_CHALLENGE2024_chirashi_v3.pdf)). Cabinet Office bousai-tech matching [UNVERIFIED].

### 6-week plan
| Week | Build | Launch/partners |
|---|---|---|
| 1 | Label schema = GEM/P-154 subset (soft storey, setback/added storey, rooftop mass, parapet/sign, short column, pounding). One district each: Kanazawa (PLATEAU) and SF Mission (SF soft-story ground truth). Write the disclaimer. | Email SimCenter, HeiGIT/MapSwipe and Kanazawa PLATEAU contacts. Post the devlog intro (with face). |
| 2 | "Spot" mode: Mapillary thumbnail, binary question, 3–5× redundancy, 10% gold tiles from the SF list. | Screenshot Saturday; X/Bluesky daily GIFs. |
| 3 | Risk heat map: P-154-style score per building, then block, then neighbourhood, overlaid on J-SHIS/NFHL. | r/gis and r/civictech feedback post. Ask one engineer to sanity-check the scoring. |
| 4 | Evacuation mode: road graph with blockage probability; player route vs shortest path; GSI shelters filtered by hazard type. | Contact a CERT chapter and a Japanese school (bousai teacher). |
| 5 | Triage puzzle ("herd"): synthetic ICU, surgery and dialysis loads; supply routing. | r/WebGames launch post (after reading the rules); Japanese X. Apply for the HOT/GFDRR calls in season. |
| 6 | Data export (CC BY 4.0 labels plus agreement stats), privacy page, school-mode toggle. | Write-up: "N labels, agreement κ, accuracy vs SF gold". That is the pitch to UNDRR and 510. |

---

## 7. Ethics and data

- **Not an engineering assessment.** The FEMA P-154 form ends in a "Detailed Structural Evaluation Required?" decision, not a safety verdict ([form](https://atcouncil.org/images/FEMA%20P-154DataCollectionFormsThirdEdition.pdf)). India's NDMA RVS (Sinha, Murty, Goyal et al.) likewise aims to "shortlist those buildings for which further assessment would be required" ([IIIT/NDMA page](https://www.iiit.ac.in/rvs/); quote from search snippet [UNVERIFIED exact page]). Brace should:
  - label everything "game estimate, not a structural assessment";
  - never show a per-address score for a real, identifiable private home in public. Show block or hex aggregates, and allow per-building views only in research or partner mode;
  - give a "what to do" link to the local authority (e.g. SF soft-story program, municipal 耐震診断 subsidies).
  Publishing "risky building" maps could affect property values and tenants. Consult a lawyer before naming buildings [opinion].
- **Minors.** The US COPPA amended rule took effect June 2025, with compliance due 22 Apr 2026. It expanded the definition of personal information and requires written security and retention programmes ([Federal Register](https://www.federalregister.gov/documents/2025/04/22/2025-05904/childrens-online-privacy-protection-rule)). In Japan, PPC guidance generally requires parental consent for children aged roughly 12–15 and under. APPI amendments promulgated July 2026 add a best-interests-of-minors duty ([Baker McKenzie](https://www.bakermckenzie.com/en/insights/japan-appi-reform-key-changes)). **School mode: no accounts, no free text, no precise location, teacher-held class codes.**
- **Consent and telemetry.** Disclose up front that "your taps become open research labels". Labels are opt-in for adults. Collect no device location; labels attach to imagery and building IDs, not to the player.
- **Licence of contributed labels.** Choose **CC BY 4.0 or CDLA-Permissive-2.0** for exported labels so CV teams and companies can use them. Exceptions:
  - Labels written *into OSM* become ODbL.
  - Image crops from Mapillary stay CC BY-SA ([Mapillary](https://help.mapillary.com/hc/en-us/articles/115001770409-Licenses)).
  - Nothing may derive from Google 3D Tiles ([Google](https://developers.google.com/maps/documentation/tile/policies)).
  Put a contributor agreement (CLA-style grant) in the terms.
- **Quality control published with the data:** per-label agreement (Scott's Pi / Fleiss κ as in MapSwipe ([docs](https://github.com/mapswipe/python-mapswipe-workers/blob/dev/docs/source/data.md))), redundancy count, gold-question accuracy per player cohort, and model-ready splits stratified by city.
- **Privacy in street imagery.** Mapillary blurs faces and plates [UNVERIFIED: verify]. Never surface people or licence plates in tasks.
- **Disaster-area sensitivity (Noto).** A fantasy skin over real disaster terrain where people died needs local consent and tone review. Prefer pre-quake or non-damaged districts for "spot" tasks, and never gamify identifiable victims' homes.
- **Medical triage puzzle:** synthetic patients only. Do not imply that real dialysis patients live at particular addresses.

---

### Key uncertainties
1. PLATEAU coverage for Wajima and Suzu (probably none).
2. Exact licence of hazard-portal tiles and A31 per municipality.
3. Whether the MHLW open data includes beds, ICU or dialysis fields.
4. r/WebGames self-promo rules.
5. Trademark clearance for any name.
6. Heavy rooftop mass has weaker formal screening support than soft storey or pounding.
