"use client"

import { useSyncExternalStore } from "react"

const subscribe = () => () => {}

/** The current year, read in the visitor's browser so it stays right without a redeploy. */
export function useYear() {
  return useSyncExternalStore(subscribe, () => new Date().getFullYear(), () => 2027)
}

export default function Year() {
  return <>{useYear()}</>
}
