# Agent-style configuration in the older HCL syntax still read by service
# agents: quoted and dotted attribute names, nested objects without `=`,
# commas between attributes.
data_dir  = "/opt/agent/data"
bind_addr = "0.0.0.0"
retry_ratio = 1e-3

client {
  enabled = true
  options {
    "driver.raw_exec.enable" = "1"
    driver.allowlist         = "docker"
  }
  "meta" {
    "rack" = "r1"
  }
}

services {
  name = "web"
  port = 8080
  connect {
    sidecar_service {
      proxy {
        upstreams = [
          {
            destination_name = "api"
            local_bind_port  = 5000
            config {
              protocol = "http"
            }
          }
        ]
      }
    }
  }
}

cache = {
  entry_fetch_max_burst = 42
},
telemetry = { disable_hostname = true }
