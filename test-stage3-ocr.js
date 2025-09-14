#!/usr/bin/env node

/**
 * Simple test script for Stage 3 OCR processing workflow
 * This tests the complete pipeline: document upload → section selection → OCR processing
 */

const fs = require('fs');
const path = require('path');

// Configuration
const BASE_URL = 'http://localhost:5000';
const TEST_DOCUMENT_PATH = path.join(__dirname, 'test-document.pdf'); // You'll need a test PDF

async function testStage3OCRWorkflow() {
  console.log('=== Stage 3 OCR Workflow Test ===\n');
  
  try {
    // Step 1: Check if test document exists
    if (!fs.existsSync(TEST_DOCUMENT_PATH)) {
      console.log('⚠️  No test document found. Please add a test PDF file at:', TEST_DOCUMENT_PATH);
      console.log('For now, testing with existing documents in the database...\n');
    }
    
    // Step 2: Get existing documents from the database
    console.log('🔍 Fetching existing documents...');
    const documentsResponse = await fetch(`${BASE_URL}/api/admin/documents`);
    
    if (!documentsResponse.ok) {
      // Try getting from submissions instead
      console.log('📋 Checking submissions for documents...');
      const submissionsResponse = await fetch(`${BASE_URL}/api/submissions`);
      const submissionsData = await submissionsResponse.json();
      
      console.log(`Found ${submissionsData.submissions?.length || 0} submissions`);
      
      if (submissionsData.submissions && submissionsData.submissions.length > 0) {
        // Look for document-type submissions
        const docSubmissions = submissionsData.submissions.filter(s => 
          s.content_type === 'document' || s.content_type === 'image'
        );
        
        console.log(`Found ${docSubmissions.length} document/image submissions`);
        
        if (docSubmissions.length > 0) {
          const testSubmission = docSubmissions[0];
          console.log(`📄 Using submission: ${testSubmission.title} (${testSubmission.id})`);
          
          // Check if this submission has associated documents
          console.log('🔎 Looking for associated documents...');
          // We'll need to check if there are documents created for this submission
        }
      }
      
      console.log('❌ No suitable test documents found. Workflow needs document data to test.');
      return;
    }
    
    const documentsData = await documentsResponse.json();
    console.log(`Found ${documentsData.documents?.length || 0} documents`);
    
    if (!documentsData.documents || documentsData.documents.length === 0) {
      console.log('❌ No documents available for testing');
      return;
    }
    
    // Step 3: Select a test document
    const testDoc = documentsData.documents[0];
    console.log(`📄 Testing with document: ${testDoc.title} (${testDoc.id})`);
    console.log(`   Status: ${testDoc.status}`);
    console.log(`   Extract intent: ${testDoc.extract_intent}`);
    
    // Step 4: Check if document has sections
    console.log('\n🔍 Checking document sections...');
    const sectionsResponse = await fetch(`${BASE_URL}/api/documents/${testDoc.id}/sections`);
    
    if (!sectionsResponse.ok) {
      console.log('❌ Could not fetch sections for document');
      return;
    }
    
    const sectionsData = await sectionsResponse.json();
    console.log(`Found ${sectionsData.sections?.length || 0} sections`);
    
    if (!sectionsData.sections || sectionsData.sections.length === 0) {
      console.log('❌ No sections found. Document needs to go through Stage 2 analysis first.');
      return;
    }
    
    // Step 5: Select some sections for OCR processing
    const sectionsToSelect = sectionsData.sections.slice(0, 2); // Take first 2 sections
    console.log(`\n📌 Selecting ${sectionsToSelect.length} sections for OCR processing:`);
    
    for (const section of sectionsToSelect) {
      console.log(`   - Section ${section.id}: ${section.section_type} (${section.preview_text?.slice(0, 50) || 'No preview'}...)`);
      
      // Mark section as selected
      const selectResponse = await fetch(`${BASE_URL}/api/sections/${section.id}/select`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ selected: true })
      });
      
      if (!selectResponse.ok) {
        console.log(`   ⚠️  Failed to select section ${section.id}`);
      }
    }
    
    // Step 6: Process selected sections with Stage 3 OCR
    console.log(`\n🔄 Starting Stage 3 OCR processing...`);
    
    const ocrResponse = await fetch(`${BASE_URL}/api/documents/${testDoc.id}/process-sections`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    });
    
    if (!ocrResponse.ok) {
      const errorText = await ocrResponse.text();
      console.log('❌ OCR processing failed:', errorText);
      return;
    }
    
    const ocrResult = await ocrResponse.json();
    console.log('✅ OCR Processing completed!');
    console.log(`📊 Results: ${ocrResult.successCount}/${ocrResult.totalSections} sections processed successfully`);
    console.log(`🔥 Total tokens used: ${ocrResult.totalTokensUsed}`);
    
    // Step 7: Display results
    console.log('\n📋 Extraction Results:');
    for (const result of ocrResult.results) {
      if (result.error) {
        console.log(`   ❌ Section ${result.sectionId}: ${result.error}`);
      } else {
        console.log(`   ✅ Section ${result.sectionId} (Page ${result.pageNum || '?'}):`);
        console.log(`      Text: ${result.text.slice(0, 100)}${result.text.length > 100 ? '...' : ''}`);
        console.log(`      Confidence: ${Math.round(result.confidence * 100)}%`);
        console.log(`      Tokens: ${result.tokensUsed}`);
      }
    }
    
    console.log('\n🎉 Stage 3 OCR workflow test completed successfully!');
    
  } catch (error) {
    console.error('❌ Test failed with error:', error.message);
    console.error('Stack trace:', error.stack);
  }
}

// Helper function for fetch (Node.js might not have it)
if (typeof fetch === 'undefined') {
  console.log('Installing node-fetch for testing...');
  try {
    global.fetch = require('node-fetch');
  } catch (e) {
    console.log('⚠️  node-fetch not available. Install with: npm install node-fetch');
    process.exit(1);
  }
}

// Run the test
testStage3OCRWorkflow().catch(console.error);