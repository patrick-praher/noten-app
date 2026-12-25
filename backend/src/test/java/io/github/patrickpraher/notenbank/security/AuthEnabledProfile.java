package io.github.patrickpraher.notenbank.security;

import io.quarkus.test.junit.QuarkusTestProfile;

import java.util.Map;

/** Login required; identities come from @TestSecurity instead of a real OIDC provider. */
public class AuthEnabledProfile implements QuarkusTestProfile {
    @Override
    public Map<String, String> getConfigOverrides() {
        return Map.of(
                "notenbank.auth.enabled", "true",
                "quarkus.oidc.tenant-enabled", "false");
    }
}
