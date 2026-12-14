package com.trustedconfigurator.browser

import com.trustedconfigurator.browser.drivers.SerialDriverFactory
import org.junit.Assert.*
import org.junit.Test

class ProlificTest {
    @Test fun onlyReportedAdapterMatches() {
        assertTrue(SerialDriverFactory.isProlific(0x067b, 0x2303))
        assertFalse(SerialDriverFactory.isProlific(0x067b, 0x0001))
        assertFalse(SerialDriverFactory.isProlific(0x1a86, 0x2303))
    }
}
