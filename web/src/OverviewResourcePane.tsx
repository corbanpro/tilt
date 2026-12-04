import React, { useEffect, useRef, useState } from "react"
import SplitPane from "react-split-pane"
import styled from "styled-components"
import { Alert, combinedAlerts } from "./alerts"
import { ApiButtonType, buttonsForComponent } from "./ApiButton"
import HeaderBar, { HeaderBarPage } from "./HeaderBar"
import { LogUpdateAction, LogUpdateEvent, useLogStore } from "./LogStore"
import OverviewResourceDetails from "./OverviewResourceDetails"
import OverviewResourceSidebar from "./OverviewResourceSidebar"
import { usePersistentState } from "./BrowserStorage"
import "./Resizer.scss"
import { useResourceNav } from "./ResourceNav"
import { useSidebarContext } from "./SidebarContext"
import StarredResourceBar, {
  starredResourcePropsFromView,
} from "./StarredResourceBar"
import { Color, Width } from "./style-helpers"
import { ResourceName, UIResource } from "./types"
import type { View } from "./webview"

type OverviewResourcePaneProps = {
  view: View
  isSocketConnected: boolean
}

let OverviewResourcePaneRoot = styled.div`
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100vh;
  background-color: ${Color.gray20};
  max-height: 100%;
`
let Main = styled.div`
  display: flex;
  width: 100%;
  // In Safari, flex-basis "auto" squishes OverviewTabBar + OverviewResourceBar
  flex: 1 1 100%;
  overflow: hidden;
  position: relative;

  .SplitPane {
    position: relative !important;
  }
  .Pane {
    display: flex;
  }
`

// Guards against bad or out-of-range values in storage. The open sidebar is
// never narrower than its default width (see OverviewResourceSidebar), and never
// wider than the window.
function sanitizeSidebarWidth(width: unknown): number {
  if (typeof width !== "number" || !isFinite(width)) {
    return Width.sidebarDefault
  }
  const max = Math.max(Width.sidebarDefault, window.innerWidth - 100)
  return Math.min(Math.max(width, Width.sidebarDefault), max)
}

export default function OverviewResourcePane(props: OverviewResourcePaneProps) {
  let nav = useResourceNav()
  const logStore = useLogStore()
  let resources = props.view?.uiResources || []
  let name = nav.invalidResource || nav.selectedResource || ""
  let r: UIResource | undefined
  let all = name === "" || name === ResourceName.all
  let starred = name === ResourceName.starred
  if (!all) {
    r = resources.find((r) => r.metadata?.name === name)
  }
  let selectedTab = ""
  if (all) {
    selectedTab = ResourceName.all
  } else if (starred) {
    selectedTab = ResourceName.starred
  } else if (r?.metadata?.name) {
    selectedTab = r.metadata.name
  }

  const { isSidebarOpen, setSidebarOpen, setSidebarClosed } =
    useSidebarContext()

  // The sidebar width (when open) is saved in localStorage so it survives
  // page refreshes.
  const [savedWidth, setSavedWidth] = usePersistentState<number>(
    "sidebar-width",
    Width.sidebarDefault
  )
  const openWidth = sanitizeSidebarWidth(savedWidth)

  const [paneSize, setPaneSize] = useState<number>(
    isSidebarOpen ? openWidth : Width.sidebarMinimum
  )

  // The most recent size reported while dragging, used to save on release.
  const draggedSize = useRef<number>(openWidth)

  // listen for changes from sidebar context in case it was toggled instead
  // being dragged past a breakpoint.
  useEffect(() => {
    setPaneSize(
      isSidebarOpen ? openWidth : Width.sidebarMinimum + 0.01
      // adds 0.01 so there's still a state diff when the user releases after dragging
    )
  }, [isSidebarOpen, openWidth])

  const [truncateCount, setTruncateCount] = useState<number>(0)

  // add a listener to rebuild alerts whenever a truncation event occurs
  // truncateCount is a dummy state variable to trigger a re-render to
  // simplify logic vs reconciliation between logStore + props
  useEffect(() => {
    const rebuildAlertsOnLogClear = (e: LogUpdateEvent) => {
      if (e.action === LogUpdateAction.truncate) {
        setTruncateCount(truncateCount + 1)
      }
    }

    logStore.addUpdateListener(rebuildAlertsOnLogClear)
    return () => logStore.removeUpdateListener(rebuildAlertsOnLogClear)
  }, [truncateCount])

  let alerts: Alert[] = []
  if (r) {
    alerts = combinedAlerts(r, logStore)
  } else if (all) {
    resources.forEach((r) => alerts.push(...combinedAlerts(r, logStore)))
  }

  const buttons = buttonsForComponent(
    props.view.uiButtons,
    ApiButtonType.Resource,
    name
  )

  const handleSplitPaneResize = (newSize: number) => {
    draggedSize.current = newSize
    if (newSize < Width.sidebarBreakpoint && isSidebarOpen) {
      setSidebarClosed()
    } else if (newSize >= Width.sidebarBreakpoint && !isSidebarOpen) {
      setSidebarOpen()
    }
  }

  return (
    <OverviewResourcePaneRoot>
      <HeaderBar
        view={props.view}
        currentPage={HeaderBarPage.Detail}
        isSocketConnected={props.isSocketConnected}
      />
      <StarredResourceBar
        {...starredResourcePropsFromView(props.view, selectedTab)}
      />
      <Main>
        <SplitPane
          split="vertical"
          size={paneSize}
          minSize={Width.sidebarMinimum}
          onDragStarted={() => {
            draggedSize.current = paneSize
          }}
          onChange={handleSplitPaneResize}
          onDragFinished={() => {
            if (draggedSize.current >= Width.sidebarBreakpoint) {
              const width = sanitizeSidebarWidth(draggedSize.current)
              setSavedWidth(width)
              setPaneSize(width)
            } else {
              setPaneSize(Width.sidebarMinimum)
            }
          }}
        >
          <OverviewResourceSidebar {...props} name={name} />
          <OverviewResourceDetails
            resource={r}
            name={name}
            alerts={alerts}
            buttons={buttons}
          />
        </SplitPane>
      </Main>
    </OverviewResourcePaneRoot>
  )
}
