-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_SiteSettings" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT,
    "legalName" TEXT,
    "city" TEXT,
    "region" TEXT,
    "country" TEXT,
    "locale" TEXT,
    "tagline" TEXT,
    "taxId" TEXT,
    "registryInfo" TEXT,
    "url" TEXT,
    "shortDescription" TEXT,
    "street" TEXT,
    "postalCode" TEXT,
    "lat" REAL,
    "lng" REAL,
    "phone" TEXT,
    "email" TEXT,
    "bookingEmail" TEXT,
    "privateEmail" TEXT,
    "openingHoursText" TEXT,
    "capacity" INTEGER,
    "minAge" INTEGER,
    "defaultTicketProvider" TEXT,
    "priceRange" TEXT,
    "orgImageId" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "SiteSettings_orgImageId_fkey" FOREIGN KEY ("orgImageId") REFERENCES "Media" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_SiteSettings" ("bookingEmail", "capacity", "city", "country", "createdAt", "defaultTicketProvider", "email", "id", "lat", "legalName", "lng", "locale", "minAge", "name", "openingHoursText", "orgImageId", "phone", "postalCode", "priceRange", "privateEmail", "region", "registryInfo", "shortDescription", "street", "tagline", "taxId", "updatedAt", "url") SELECT "bookingEmail", "capacity", "city", "country", "createdAt", "defaultTicketProvider", "email", "id", "lat", "legalName", "lng", "locale", "minAge", "name", "openingHoursText", "orgImageId", "phone", "postalCode", "priceRange", "privateEmail", "region", "registryInfo", "shortDescription", "street", "tagline", "taxId", "updatedAt", "url" FROM "SiteSettings";
DROP TABLE "SiteSettings";
ALTER TABLE "new_SiteSettings" RENAME TO "SiteSettings";
CREATE INDEX "SiteSettings_orgImageId_idx" ON "SiteSettings"("orgImageId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
