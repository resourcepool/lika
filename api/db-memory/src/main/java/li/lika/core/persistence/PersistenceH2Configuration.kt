package li.lika.core.persistence

import jakarta.annotation.PostConstruct
import li.lika.core.persistence.props.H2Properties
import org.slf4j.LoggerFactory
import org.springframework.boot.context.properties.EnableConfigurationProperties
import org.springframework.context.annotation.Configuration

@Configuration
@EnableConfigurationProperties(H2Properties::class)
class PersistenceH2Configuration {

    val logger = LoggerFactory.getLogger(javaClass)

    @PostConstruct
    fun init() {
        logger.info("Initialized H2 in-memory Database")
    }


}
