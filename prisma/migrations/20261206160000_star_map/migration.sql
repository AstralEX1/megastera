CREATE TABLE "stars" (
    "id" UUID NOT NULL,
    "ownerAddress" VARCHAR(42) NOT NULL,
    "slotIndex" INTEGER NOT NULL,
    "seed" CHAR(66) NOT NULL,
    "algorithmVersion" VARCHAR(32) NOT NULL,
    "starClass" VARCHAR(16) NOT NULL,
    "rarity" VARCHAR(16) NOT NULL,
    "mass" INTEGER NOT NULL,
    "affinityType" VARCHAR(32) NOT NULL,
    "coreMineralsPerDayMicros" BIGINT NOT NULL,
    "fusedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "stars_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "stars_slotIndex_range_check" CHECK ("slotIndex" >= 0 AND "slotIndex" < 256)
);

CREATE TABLE "star_fusions" (
    "planetId" UUID NOT NULL,
    "starId" UUID NOT NULL,

    CONSTRAINT "star_fusions_pkey" PRIMARY KEY ("planetId")
);

CREATE TABLE "orbit_assignments" (
    "id" UUID NOT NULL,
    "planetId" UUID NOT NULL,
    "starId" UUID NOT NULL,
    "orbitIndex" INTEGER NOT NULL,
    "assignedAt" TIMESTAMPTZ(3) NOT NULL,
    "removedAt" TIMESTAMPTZ(3),

    CONSTRAINT "orbit_assignments_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "orbit_assignments_orbitIndex_check" CHECK ("orbitIndex" >= 0)
);

CREATE UNIQUE INDEX "stars_slotIndex_key" ON "stars"("slotIndex");
CREATE UNIQUE INDEX "stars_seed_key" ON "stars"("seed");
CREATE INDEX "stars_ownerAddress_fusedAt_idx" ON "stars"("ownerAddress", "fusedAt");
CREATE INDEX "star_fusions_starId_idx" ON "star_fusions"("starId");
CREATE INDEX "orbit_assignments_planetId_idx" ON "orbit_assignments"("planetId");
CREATE UNIQUE INDEX "orbit_assignments_active_planet_key" ON "orbit_assignments"("planetId") WHERE "removedAt" IS NULL;
CREATE INDEX "orbit_assignments_active_star_idx" ON "orbit_assignments"("starId") WHERE "removedAt" IS NULL;

ALTER TABLE "star_fusions" ADD CONSTRAINT "star_fusions_planetId_fkey" FOREIGN KEY ("planetId") REFERENCES "backend_planets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "star_fusions" ADD CONSTRAINT "star_fusions_starId_fkey" FOREIGN KEY ("starId") REFERENCES "stars"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "orbit_assignments" ADD CONSTRAINT "orbit_assignments_planetId_fkey" FOREIGN KEY ("planetId") REFERENCES "backend_planets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "orbit_assignments" ADD CONSTRAINT "orbit_assignments_starId_fkey" FOREIGN KEY ("starId") REFERENCES "stars"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "stars" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "star_fusions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "orbit_assignments" ENABLE ROW LEVEL SECURITY;
