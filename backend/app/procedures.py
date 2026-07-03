"""Procedure catalog. A procedure is config, not code (locked decision):
{regions, photo protocol, sitting schedule, metrics, optional simulation module}.
Phase 1 procedures are active; later phases render as coming-soon cards."""

PROCEDURES = [
    # ---- Phase 1 (active in POC) ----
    {
        "key": "botox",
        "name": "Botox / Brotox",
        "phase": 1,
        "active": True,
        "mode": "simulation",  # simulation + before/after documentation
        "regions": ["forehead", "glabella", "crows_feet"],
        "default_sittings": 1,
        "blurb": "Wrinkle relaxation for forehead lines, frown lines and crow's feet. "
                 "AI shows a predicted result on the patient's own photo, with a "
                 "masculine-brow preset for male patients.",
    },
    {
        "key": "acne",
        "name": "Acne Treatment",
        "phase": 1,
        "active": True,
        "mode": "tracking",  # documentation only — never simulated
        "regions": ["full_face"],
        "default_sittings": 6,
        "blurb": "Sitting-by-sitting photo timeline showing real improvement across "
                 "the treatment course. Standardized angles via ghost-overlay capture.",
    },
    {
        "key": "pigmentation",
        "name": "Pigmentation / Melasma / Tan",
        "phase": 1,
        "active": True,
        "mode": "tracking",
        "regions": ["full_face"],
        "default_sittings": 6,
        "blurb": "Track melasma, tanning and dark-spot treatments (peels, laser toning) "
                 "with aligned photos across sittings — the #1 concern for Indian skin.",
    },
    # ---- Phase 2 ----
    {
        "key": "laser_hair_removal",
        "name": "Laser Hair Removal",
        "phase": 2,
        "active": False,
        "mode": "tracking",
        "regions": ["face", "underarms", "arms", "legs"],
        "default_sittings": 8,
        "blurb": "India's highest-volume aesthetic procedure. 6–8 sitting tracker with "
                 "per-area photos showing progressive hair reduction.",
    },
    {
        "key": "acne_scars",
        "name": "Acne Scar Treatment (MNRF / CO2)",
        "phase": 2,
        "active": False,
        "mode": "tracking",
        "regions": ["full_face"],
        "default_sittings": 5,
        "blurb": "Microneedling RF, subcision and laser resurfacing progress across "
                 "sittings — texture improvement patients can actually see.",
    },
    {
        "key": "hair_prp",
        "name": "Hair Loss / PRP / GFC",
        "phase": 2,
        "active": False,
        "mode": "tracking",
        "regions": ["scalp_vertex", "hairline"],
        "default_sittings": 6,
        "blurb": "Standardized scalp photos (vertex, hairline) across PRP/GFC sessions "
                 "to show density improvement.",
    },
    # ---- Phase 3 ----
    {
        "key": "fillers",
        "name": "Dermal Fillers",
        "phase": 3,
        "active": False,
        "mode": "simulation",
        "regions": ["lips", "under_eye", "cheeks", "chin"],
        "default_sittings": 1,
        "blurb": "AI preview for lips, under-eye hollows, cheeks and chin — built on the "
                 "same simulation engine as Botox.",
    },
    {
        "key": "medifacial",
        "name": "Medifacials / Skin Boosters",
        "phase": 3,
        "active": False,
        "mode": "tracking",
        "regions": ["full_face"],
        "default_sittings": 4,
        "blurb": "HydraFacial, skin boosters, exosome/PDRN treatments — glow and texture "
                 "documentation across sessions.",
    },
    {
        "key": "skin_tightening",
        "name": "HIFU / RF Tightening / Thread Lift",
        "phase": 3,
        "active": False,
        "mode": "tracking",
        "regions": ["full_face", "jawline"],
        "default_sittings": 3,
        "blurb": "Non-surgical lifting and tightening with before/after jawline "
                 "documentation.",
    },
    # ---- Phase 4 ----
    {
        "key": "vitiligo",
        "name": "Vitiligo Treatment",
        "phase": 4,
        "active": False,
        "mode": "tracking",  # hard rule: never simulation
        "regions": ["affected_areas"],
        "default_sittings": 10,
        "blurb": "Repigmentation tracking across long treatment courses. "
                 "Documentation only.",
    },
    {
        "key": "tattoo_removal",
        "name": "Tattoo Removal",
        "phase": 4,
        "active": False,
        "mode": "tracking",
        "regions": ["tattoo_area"],
        "default_sittings": 8,
        "blurb": "Fade tracking across laser sessions.",
    },
    {
        "key": "stretch_marks",
        "name": "Stretch Marks / Keloids / Scars",
        "phase": 4,
        "active": False,
        "mode": "tracking",
        "regions": ["body_area"],
        "default_sittings": 6,
        "blurb": "Body-area documentation for stretch marks, keloids and scar revision.",
    },
    {
        "key": "mole_wart",
        "name": "Mole / Wart / Skin Tag Removal",
        "phase": 4,
        "active": False,
        "mode": "tracking",
        "regions": ["spot"],
        "default_sittings": 1,
        "blurb": "Simple pre/post documentation for minor excisions.",
    },
]

BY_KEY = {p["key"]: p for p in PROCEDURES}
