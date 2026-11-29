import type { FieldSpec } from "@/components/forms/form-dialog";
import type { DirectoryPerson } from "@/features/members/directory";

export const teamFields = (departments: { id: string; name: string }[]): FieldSpec[] => [
  { name: "name", label: "Name", required: true, maxLength: 80 },
  { name: "description", label: "Description (optional)", type: "textarea", maxLength: 500 },
  {
    name: "departmentId",
    label: "Department",
    type: "select",
    options: [{ value: "", label: "No department" }, ...departments.map((d) => ({ value: d.id, label: d.name }))],
  },
  { name: "isPrivate", label: "Private: only its members and team managers see it", type: "checkbox" },
];

export const departmentFields = (people: DirectoryPerson[]): FieldSpec[] => [
  { name: "name", label: "Name", required: true, maxLength: 80 },
  { name: "description", label: "Description (optional)", type: "textarea", maxLength: 500 },
  {
    name: "headUserId",
    label: "Head of department",
    type: "select",
    options: [
      { value: "", label: "Nobody yet" },
      ...people.filter((p) => !p.isExternal).map((p) => ({ value: p.userId, label: p.name })),
    ],
  },
];
