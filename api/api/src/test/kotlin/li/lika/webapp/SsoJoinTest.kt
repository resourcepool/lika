package li.lika.webapp

import li.lika.common.exceptions.InvalidCredentialsException
import li.lika.common.models.AuthProviderType
import li.lika.common.models.LikaClaims
import li.lika.common.models.SsoConfig
import li.lika.common.models.User
import li.lika.core.services.auth.IdentityProvider
import li.lika.core.services.auth.ProviderSession
import li.lika.core.services.auth.VerifiedToken
import org.junit.jupiter.api.Assertions.*
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Import
import org.springframework.context.annotation.Primary
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*
import java.time.Instant
import java.util.Base64
import java.util.concurrent.ConcurrentHashMap

/**
 * Joining Lika with an account of the identity provider (e.g. Google), instead of choosing a password:
 * the first admin with the setup token, invited users with their invitation.
 */
@Import(SsoJoinTest.FakeProviderConfig::class)
class SsoJoinTest : ApiTestSupport() {

    /**
     * Single sign-on without a real provider: the authorization code is `subject|email|verified|name`.
     * Tokens are JWT-shaped, `fake.<base64url subject>.sig`, and carry the claims last pushed.
     */
    class FakeProvider : IdentityProvider {
        override val type = AuthProviderType.FIREBASE
        override val passwordSignIn = false
        val claims = ConcurrentHashMap<String, LikaClaims>()
        private val accounts = ConcurrentHashMap<String, Triple<String, Boolean, String>>()
        var exchanges = 0

        override fun sso() = SsoConfig("Google", "https://accounts.test/auth", "client", "openid email profile")

        override fun exchangeCode(code: String, codeVerifier: String, redirectUri: String): ProviderSession {
            exchanges++
            val (subject, email, verified, name) = code.split("|")
            accounts[subject] = Triple(email, verified.toBoolean(), name)
            return session(subject)
        }

        override fun refresh(refreshToken: String) = session(refreshToken.removePrefix("refresh:"))

        override fun verify(token: String): VerifiedToken {
            val subject = runCatching { String(Base64.getUrlDecoder().decode(token.split(".")[1])) }.getOrNull() ?: throw InvalidCredentialsException("Invalid token")
            val (email, verified, name) = accounts[subject] ?: throw InvalidCredentialsException("Invalid token")
            return VerifiedToken(subject, claims[subject], email, verified, Instant.now().minusSeconds(5), name = name)
        }

        override fun pushClaims(user: User) {
            user.externalId?.let { claims[it] = user.claims() }
        }

        private fun session(subject: String): ProviderSession {
            val token = "fake.${Base64.getUrlEncoder().withoutPadding().encodeToString(subject.toByteArray())}.sig"
            return ProviderSession(token, "refresh:$subject", 300, verify(token))
        }
    }

    @TestConfiguration
    class FakeProviderConfig {
        @Bean
        @Primary
        fun fakeProvider() = FakeProvider()
    }

    @Autowired
    lateinit var provider: FakeProvider

    private fun ssoToken(code: String, extra: Map<String, String>, expectedStatus: Int = 200) =
        anonymous(post("/api/auth/sso/token").json(mapOf("code" to code, "codeVerifier" to "verifier", "redirectUri" to "https://lika.test/auth/callback") + extra), expectedStatus)!!

    @Test
    fun `the first admin is created with their account, without a password`() {
        assertTrue(anonymous(get("/api/auth/config"))!!["setupRequired"].asBoolean())

        val before = provider.exchanges
        val wrong = ssoToken("g-root|root@sso.test|true|Root", mapOf("setupToken" to "wrong"), 403)
        assertEquals("invalid-setup-token", wrong["errorCode"].asString())
        assertEquals(before, provider.exchanges, "the code is kept for a valid attempt")

        val unverified = ssoToken("g-root|root@sso.test|false|Root", mapOf("setupToken" to SETUP_TOKEN), 403)
        assertEquals("email-not-verified", unverified["errorCode"].asString())
        assertTrue(anonymous(get("/api/auth/config"))!!["setupRequired"].asBoolean())

        val session = ssoToken("g-root|Root@SSO.test|true|Root From Google", mapOf("setupToken" to SETUP_TOKEN))
        assertEquals("root@sso.test", session.email)
        assertTrue(session["user"]["admin"].asBoolean())
        assertEquals("g-root", session["user"]["externalId"].asString())
        assertEquals("Root From Google", session["user"]["name"].asString())
        assertTrue(provider.claims["g-root"]!!.admin)
        call(session.access, get("/api/admin/domains"))
        assertFalse(anonymous(get("/api/auth/config"))!!["setupRequired"].asBoolean())

        // Done once only
        assertEquals("setup-done", ssoToken("g-other|other@sso.test|true|Other", mapOf("setupToken" to SETUP_TOKEN), 409)["errorCode"].asString())
    }

    @Test
    fun `an invited user accepts with the account of the invited email`() {
        val domain = createDomain()
        val email = "${unique("ada")}@sso.test"
        val invitation = call(ADMIN_TOKEN, post("/api/users/invitations").json(mapOf("email" to email, "name" to "Ada", "domains" to mapOf(domain.id to "editor"))))!!
        val token = invitation.linkToken

        val other = ssoToken("g-mallory|mallory@sso.test|true|Mallory", mapOf("invitationToken" to token), 403)
        assertEquals("invitation-email-mismatch", other["errorCode"].asString())
        anonymous(get("/api/auth/invitations/$token"))

        val session = ssoToken("g-$email|$email|true|Ada Lovelace", mapOf("invitationToken" to token))
        assertEquals(email, session.email)
        assertEquals("active", session["user"]["status"].asString())
        assertEquals("Ada", session["user"]["name"].asString(), "the name of the invitation is kept")
        assertEquals("editor", provider.claims["g-$email"]!!.domains[domain.id]!!.value)
        createLink(session.access, domain.id)

        assertEquals("invalid-link", anonymous(get("/api/auth/invitations/$token"), 400)!!["errorCode"].asString())
        // Later sign-ins go through the linked account
        assertEquals(session.userId, ssoToken("g-$email|$email|true|Ada", emptyMap())["user"]["id"].asString())
    }

    @Test
    fun `an invitation link cannot be used twice, nor without its token`() {
        val email = "${unique("bob")}@sso.test"
        val token = call(ADMIN_TOKEN, post("/api/users/invitations").json(mapOf("email" to email, "domains" to mapOf(createDomain().id to "viewer"))))!!.linkToken
        assertEquals("invalid-link", ssoToken("g-x|$email|true|Bob", mapOf("invitationToken" to "nope"), 400)["errorCode"].asString())
        ssoToken("g-$email|$email|true|Bob", mapOf("invitationToken" to token))
        assertEquals("invalid-link", ssoToken("g-$email|$email|true|Bob", mapOf("invitationToken" to token), 400)["errorCode"].asString())
    }
}
