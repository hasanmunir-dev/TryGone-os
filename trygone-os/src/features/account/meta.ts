export const GENDERS = {
  female: "Female",
  male: "Male",
  other: "Other",
  undisclosed: "Prefer not to say",
} as const;

export type PersonalDetails = {
  date_of_birth: string;
  gender: string;
  address: string;
  city: string;
  country: string;
  emergency_contact_name: string;
  emergency_contact_relation: string;
  emergency_contact_phone: string;
};

export const DETAIL_COLUMNS =
  "date_of_birth, gender, address, city, country, emergency_contact_name, emergency_contact_relation, emergency_contact_phone";

/** The database table arrived with migration 20261130000300. */
export const isMissingTable = (error: { code?: string } | null) => error?.code === "42P01" || error?.code === "PGRST205";
