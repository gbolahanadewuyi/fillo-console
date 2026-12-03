import { useControlWhatsNew } from "@/hooks/useControlApi";
import { Logo } from "@/components/Logo";
import { NavLink } from "@/components/NavLink";
import { useLocation } from "react-router-dom";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarHeader,
  SidebarFooter,
  useSidebar,
} from "@/components/ui/sidebar";
import type { PlatformRole } from "@/contexts/AuthContext";
import { NAV } from "@/lib/nav";
import { canViewPage } from "@/lib/permissions";

export function AppSidebar({ platformRole }: { platformRole?: PlatformRole }) {
  const { state } = useSidebar();
  const collapsed = state === "collapsed";
  const location = useLocation();

  function isActive(url: string) {
    if (url === "/") return location.pathname === "/";
    return location.pathname === url || location.pathname.startsWith(url + "/");
  }

  return (
    <Sidebar collapsible="icon" className="border-r-0">
      <SidebarHeader className="p-4">
        {collapsed ? (
          <Logo size={32} variant="mark" onDark />
        ) : (
          <div className="flex items-center gap-2">
            <Logo size={36} onDark />
            <span className="text-[10px] uppercase tracking-widest text-sidebar-foreground/50 font-semibold">Console</span>
          </div>
        )}
      </SidebarHeader>

      <SidebarContent className="scrollbar-thin">
        {NAV.map((group) => {
          const items = group.items.filter((item) => canViewPage(platformRole, item.page));
          if (items.length === 0) return null;
          return (
            <SidebarGroup key={group.label}>
              <SidebarGroupLabel className="text-sidebar-foreground/40 text-[10px] uppercase tracking-wider">{group.label}</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {items.map((item) => (
                    <SidebarMenuItem key={item.page}>
                      <SidebarMenuButton asChild isActive={isActive(item.url)}>
                        <NavLink
                          to={item.url}
                          end={item.url === "/"}
                          className="flex items-center gap-3 text-sidebar-foreground/70 hover:text-sidebar-foreground hover:bg-sidebar-accent/50 transition-colors"
                          activeClassName="!bg-sidebar-accent !text-sidebar-accent-foreground font-medium"
                        >
                          <item.icon className="h-4 w-4 shrink-0" />
                          {!collapsed && <span className="flex-1 text-sm">{item.title}</span>}
                          {!collapsed && item.page === "whats-new" && <DraftCount />}
                        </NavLink>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  ))}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          );
        })}
      </SidebarContent>

      <SidebarFooter className="p-3">
        {!collapsed && <div className="text-[10px] text-sidebar-foreground/30 text-center leading-tight">Fillo Console</div>}
      </SidebarFooter>
    </Sidebar>
  );
}

/** Notes written but not yet published: a reminder that someone has to review them and press Publish after a release. */
export function DraftCount() {
  const { data } = useControlWhatsNew();
  const drafts = data?.filter((n) => !n.publishedAt).length ?? 0;
  if (drafts === 0) return null;
  return (
    <span aria-label={`${drafts} ${drafts === 1 ? "note" : "notes"} waiting to be published`} className="rounded-full bg-primary px-1.5 text-[10px] font-medium text-primary-foreground">
      {drafts}
    </span>
  );
}
