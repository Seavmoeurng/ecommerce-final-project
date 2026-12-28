import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

export function formatPrice(amount: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
  }).format(amount);
}

export function formatDuration(totalSeconds: number): string {
  if (!totalSeconds || totalSeconds <= 0) return "0m";
  const hours = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  if (hours > 0) return `${hours}h ${mins}m`;
  if (mins > 0) return `${mins}m ${secs > 0 ? `${secs}s` : ""}`.trim();
  return `${secs}s`;
}

export function levelLabel(level: string): string {
  switch (level) {
    case "BEG":
      return "Beginner";
    case "INT":
      return "Intermediate";
    case "ADV":
      return "Expert";
    default:
      return level;
  }
}

export function orderStatusLabel(status: string): string {
  switch (status) {
    case "PEND":
      return "Waiting for payment";
    case "PAID":
      return "Paid";
    case "REFUND":
      return "Refunded";
    default:
      return status;
  }
}

export function courseStatusLabel(status: string): string {
  switch (status) {
    case "DRAFT":
      return "Draft";
    case "REV":
      return "In review";
    case "PUB":
      return "Published";
    default:
      return status;
  }
}

export function requestStatusLabel(status: string): string {
  switch (status) {
    case "PENDING":
      return "Pending";
    case "APPROVED":
      return "Approved";
    case "REJECTED":
      return "Rejected";
    default:
      return status;
  }
}

export function roleLabel(role: string): string {
  switch (role) {
    case "STUDENT":
      return "Student";
    case "INSTRUCTOR":
      return "Instructor";
    case "ADMIN":
      return "Admin";
    default:
      return role;
  }
}
