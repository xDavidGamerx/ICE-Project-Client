export const ICE_JWT_CONFIG = {
  issuer: "ice-web",
  audience: "ice-api",
  subjectClaim: "sub",
  clientBrandClaim: "client_brand",
  allowedClientBrands: ["ICE-WEB", "ICE-1.8.8", "ICE-1.21"] as const
};

export type IceClientBrand = (typeof ICE_JWT_CONFIG.allowedClientBrands)[number];

export function normalizeClientBrand(value: string): IceClientBrand {
  const brand = value.trim().toUpperCase();

  if (!ICE_JWT_CONFIG.allowedClientBrands.includes(brand as IceClientBrand)) {
    throw new Error("Unsupported ICE client brand");
  }

  return brand as IceClientBrand;
}
