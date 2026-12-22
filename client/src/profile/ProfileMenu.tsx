import type { MouseEvent } from "react"
import { useQuery } from "@tanstack/react-query"
import { UserIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { fetchApi } from "@/lib/api"
import { navigate } from "@/lib/location"

/** The gateway's answer for the signed-in owner. */
type UserInfo = { email: string; additionalClaims?: { name?: string } }

function useProfileName() {
  return useQuery({
    queryKey: ["profile"],
    queryFn: () => fetchApi<UserInfo>("/oauth2/userinfo"),
    select: (user) => user.additionalClaims?.name?.trim() || undefined,
    staleTime: Infinity,
  })
}

/** "Test User" gives "TU", as Learn Language shows it. */
function initials(name: string): string {
  return name
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .toUpperCase()
}

export function ProfileMenu() {
  const { data: name } = useProfileName()

  function openSettings(event: MouseEvent<HTMLAnchorElement>) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return
    }
    event.preventDefault()
    navigate("/settings")
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="Profile menu"
        className="flex rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <Avatar>
          <AvatarFallback className="font-medium text-strong-foreground">
            {name ? (
              initials(name)
            ) : (
              <HugeiconsIcon icon={UserIcon} strokeWidth={2} />
            )}
          </AvatarFallback>
        </Avatar>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto">
        {name && (
          <>
            <DropdownMenuGroup>
              <DropdownMenuLabel className="text-sm text-strong-foreground">
                {name}
              </DropdownMenuLabel>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
          </>
        )}
        <DropdownMenuItem
          render={<a href="/settings" onClick={openSettings} />}
        >
          Settings
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
